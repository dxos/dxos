//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Command, enter, insertText } from 'wordgard/command';
import { Leaf } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { blockquote, bulletList, codeBlock, heading, orderedList } from 'wordgard/schema';
import { Heading } from 'wordgard/types';

import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import {
  type LineHintOptions,
  ObjectLink,
  type SuggestionRequest,
  applySuggestion,
  createBasicExtensions,
  createObjectNode,
  lineHint,
  objects,
} from '../../extensions/index.ts';
import { DocumentEditor } from '../DocumentEditor/DocumentEditor.tsx';
import { formatHtml } from '../DocumentEditor/testing.ts';
import { type SuggestionItem, SuggestionPopover, useSuggestions } from './SuggestionPopover.tsx';

const content = [
  '<h1>Suggestions</h1>',
  '<p>Type <code>/</code> at the start of a word for block commands, or <code>@</code> to mention someone. ',
  'Arrow keys move the highlight; Enter or Tab applies it; Escape closes the list.</p>',
  '<p>Rest the caret on an empty line to see a hint; below a heading, the hint is about the heading.</p>',
  '<h3>Garden</h3>',
  '<p></p>',
].join('');

/** "Press / or @ for suggestions", with the keys drawn as key caps. */
const keyHint = () => {
  const keyCap = (key: string) => {
    const element = document.createElement('kbd');
    element.textContent = key;
    return element;
  };
  const hint = document.createElement('span');
  hint.append('Press', keyCap('/'), 'or', keyCap('@'), 'for suggestions');
  return hint;
};

/** Block commands: the trigger and query are removed, then the current block is converted. */
const commands: { id: string; label: string; icon: string; run: Command.Bound | Command }[] = [
  { id: 'heading1', label: 'Heading 1', icon: 'ph--text-h-one--regular', run: heading.button1.run },
  { id: 'heading2', label: 'Heading 2', icon: 'ph--text-h-two--regular', run: heading.button2.run },
  { id: 'heading3', label: 'Heading 3', icon: 'ph--text-h-three--regular', run: heading.button3.run },
  { id: 'bullet', label: 'Bullet list', icon: 'ph--list-bullets--regular', run: bulletList.toggleButton.run },
  { id: 'ordered', label: 'Numbered list', icon: 'ph--list-numbers--regular', run: orderedList.toggleButton.run },
  { id: 'quote', label: 'Quote', icon: 'ph--quotes--regular', run: blockquote.button.run },
  { id: 'code', label: 'Code block', icon: 'ph--code-block--regular', run: codeBlock.button.run },
];

const people = ['Alice Archer', 'Bob Brown', 'Carol Chen', 'Dan Diaz', 'Erin Evans', 'Frank Fox', 'Grace Green'];

const getItems = ({ trigger, query }: Pick<SuggestionRequest, 'trigger' | 'query'>): SuggestionItem[] => {
  const match = (label: string) => label.toLowerCase().includes(query.toLowerCase());
  if (trigger === '/') {
    return commands
      .filter(({ label }) => match(label))
      .map(({ id, label, icon, run }) => ({
        id,
        label,
        icon,
        apply: (editor: Wordgard, request: SuggestionRequest) => {
          applySuggestion(editor, request, '');
          Command.dispatch(editor, run);
        },
      }));
  }

  return people.filter(match).map((name) => ({
    id: name,
    label: name,
    icon: 'ph--user--regular',
    apply: (editor: Wordgard, request: SuggestionRequest) =>
      applySuggestion(editor, request, [
        createObjectNode(ObjectLink, { url: `echo:///${name.toLowerCase().replace(/\s+/g, '-')}`, label: name }),
        Leaf.text(' '),
      ]),
  }));
};

const HINT_DELAY = 500;

type GetHint = LineHintOptions['getHint'];

/** Reads the document: under a heading the hint proposes writing about it; elsewhere it names the triggers. */
const getHint: GetHint = ({ doc, pos }) => {
  const above = doc.resolve(pos).textblockParent?.previousSibling;
  return above?.isPlot && above.type === Heading && above.content.length > 0
    ? `Write about ${above.textContent()}…`
    : keyHint;
};

/** Suggests a prompt to complete with Tab: about the heading above, or a summary of what precedes it. */
const getPrompt: GetHint = ({ doc, pos }) => {
  const above = doc.resolve(pos).textblockParent?.previousSibling;
  return above?.isPlot && above.type === Heading && above.content.length > 0
    ? { completion: `List what to plant in the ${above.textContent().toLowerCase()} this spring.` }
    : { completion: 'Summarize the notes above in three bullet points.' };
};

const hints = { keys: getHint, prompt: getPrompt } satisfies Record<string, GetHint>;

/** Args stay serializable: the manager echoes them back, and a function that cannot make the trip re-renders the story. */
type StoryProps = Pick<LineHintOptions, 'focusOnly'> & { hint?: keyof typeof hints };

/** The editor with `/` and `@` suggestion lists on the left, and the document it produces, as HTML, on the right. */
const DefaultStory = ({ hint = 'keys', focusOnly }: StoryProps) => {
  const { extension, ...popoverProps } = useSuggestions({ triggers: ['/', '@'], getItems: useCallback(getItems, []) });
  const extensions = useMemo(
    () => [
      createBasicExtensions(),
      objects(),
      extension,
      lineHint({ getHint: hints[hint], focusOnly, delay: HINT_DELAY }),
    ],
    [extension, hint, focusOnly],
  );
  const [html, setHtml] = useState<string>();

  return (
    <div className='grid grid-cols-2 size-full overflow-hidden bg-base-surface text-fg'>
      <DocumentEditor.Root>
        <div className='flex flex-col overflow-hidden border-e border-separator'>
          <DocumentEditor.View
            initialValue={content}
            extensions={extensions}
            autoFocus
            onChange={setHtml}
            ref={(controller) => setHtml(controller?.getHtml())}
          />
          <SuggestionPopover {...popoverProps} />
        </div>
      </DocumentEditor.Root>
      <div className='grid grid-rows-[minmax(0,1fr)] overflow-hidden' data-testid='document.html'>
        <SyntaxHighlighter language='html' classNames='text-xs' fallback=''>
          {html ? formatHtml(html) : ''}
        </SyntaxHighlighter>
      </div>
    </div>
  );
};

const meta = {
  title: 'ui/react-ui-document/Suggestions',
  render: DefaultStory,
  args: { hint: 'keys' },
  decorators: [withTheme(), withRegistry, withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations, ...editorTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * `/` offers block commands and `@` offers people, filtered by what is typed after the trigger.
 *
 * Test:
 * 1. Type `/` in the empty paragraph: the list shows every block command.
 * 2. Type `hea`: only the headings remain; ArrowDown then Enter makes the paragraph a level-2 heading.
 * 3. Type `@` after a space: the list shows people; click one to insert a chip.
 * 4. Type `@b` then Escape: the list closes and `@b` stays as typed.
 */
export const Default: Story = {};

const getEditor = (canvasElement: HTMLElement): Wordgard => {
  const root = canvasElement.querySelector('wordgard-editor');
  const editor = root && Wordgard.findFromDOM(root);
  if (!editor) {
    throw new Error('Editor not found');
  }
  return editor;
};

/** Types at the caret; `userEvent` typing does not reach Wordgard. */
const type = (editor: Wordgard, text: string) => {
  const { head } = editor.state.selection;
  Command.dispatch(editor, insertText, { from: head, to: head, insert: text, userEvent: 'input.type' });
};

/** Opens each list, filters it, and applies items with the keyboard and the mouse. */
export const Keyboard: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(canvasElement.querySelector('wordgard-editor')).not.toBeNull());
    const editor = getEditor(canvasElement);
    editor.focus();
    const end = editor.state.doc.length - 1;
    editor.dispatch({ selection: { anchor: end } });

    type(editor, '/');
    const list = await body.findByTestId('document.suggestions');
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(commands.length));

    type(editor, 'hea');
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(3));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('Heading 2'));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.querySelector('wg-content h2')).not.toBeNull());
    await waitFor(() => expect(body.queryByTestId('document.suggestions')).toBeNull());

    type(editor, 'Hello @car');
    const people = await body.findByTestId('document.suggestions');
    await userEvent.click(within(people).getByRole('option', { name: 'Carol Chen' }));
    await waitFor(() => expect(canvasElement.querySelector('wg-content h2 dx-anchor')).toHaveTextContent('Carol Chen'));

    type(editor, '@x');
    await waitFor(() => expect(body.queryByTestId('document.suggestions')).toBeNull());
    type(editor, ' @b');
    await body.findByTestId('document.suggestions');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(body.queryByTestId('document.suggestions')).toBeNull());
    await expect(canvasElement.querySelector('wg-content h2')).toHaveTextContent('@x @b');
  },
};

/** The start of each textblock's content, in document order. */
const textblockStarts = (editor: Wordgard): number[] => {
  const starts: number[] = [];
  editor.state.doc.iterate(0, editor.state.doc.length, (node, pos) => {
    if (node.isPlot && node.isTextblock) {
      starts.push(pos + 1);
    }
  });
  return starts;
};

/** The hint shows once the caret rests on an empty line, says what the document suggests, and goes on typing. */
export const LineHint: Story = {
  // A story opened from the sidebar leaves focus outside its frame, so the editor never has it.
  args: { focusOnly: false },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('wordgard-editor')).not.toBeNull());
    const editor = getEditor(canvasElement);
    // The initial content replaces the document after mount, which would clear a hint scheduled before it.
    await waitFor(() => expect(editor.state.doc.textContent()).toContain('Garden'));
    editor.focus();
    const hint = () => canvasElement.querySelector('.wg-line-hint');

    // The last paragraph is empty, below the "Garden" heading.
    editor.dispatch({ selection: { anchor: textblockStarts(editor).at(-1) ?? 0 } });
    await waitFor(() => expect(hint()).toHaveTextContent('Write about Garden…'), { timeout: HINT_DELAY * 4 });

    type(editor, 'Tomatoes');
    await waitFor(() => expect(hint()).toBeNull());

    // A new empty line below text gets the trigger hint.
    Command.dispatch(editor, enter);
    await waitFor(() => expect(hint()).toHaveTextContent('Press/or@for suggestions'), { timeout: HINT_DELAY * 4 });
  },
};

/** The hint is a suggested prompt: Tab inserts it, and typing anything else dismisses it. */
export const PromptSuggestion: Story = {
  // A story opened from the sidebar leaves focus outside its frame, so the editor never has it.
  args: { hint: 'prompt', focusOnly: false },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('wordgard-editor')).not.toBeNull());
    const editor = getEditor(canvasElement);
    // The initial content replaces the document after mount, which would clear a hint scheduled before it.
    await waitFor(() => expect(editor.state.doc.textContent()).toContain('Garden'));
    editor.focus();
    const hint = () => canvasElement.querySelector('.wg-line-hint');
    const prompt = 'List what to plant in the garden this spring.';

    const start = textblockStarts(editor).at(-1) ?? 0;
    editor.dispatch({ selection: { anchor: start } });
    await waitFor(() => expect(hint()).toHaveTextContent(`${prompt}Tab`), { timeout: HINT_DELAY * 4 });

    await userEvent.keyboard('{Tab}');
    await waitFor(() => expect(hint()).toBeNull());
    await expect(editor.state.doc.textContent()).toContain(prompt);
    await expect(editor.state.selection.head).toBe(start + prompt.length);
  },
};
