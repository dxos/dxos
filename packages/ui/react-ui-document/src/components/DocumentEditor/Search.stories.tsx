//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Editor, tableEditor as markdownTableEditor, useEditorContext } from '@dxos/react-ui-editor';
import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import {
  EditorView,
  type WidgetState,
  createBasicExtensions as createEditorExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  widgetHost,
} from '@dxos/ui-editor';

import { translations } from '#translations';

import { createBasicExtensions } from '../../extensions/index.ts';
import { type ImageUpload, MarkdownImagePicker } from '../ImagePicker/index.ts';
import { tableEditor } from '../TableWidget/index.ts';
import { DocumentEditor } from './DocumentEditor.tsx';

/** One text in both formats: five gardens, one of them capitalised and one part of a longer word. */
const markdown = [
  '# Garden notes',
  '',
  'The **garden** grows what you plant in it.',
  '',
  '- Water the garden at dusk.',
  '- Ask the gardener about the kale.',
  '',
  'Leave the garden to rest in winter.',
  '',
].join('\n');

const html = [
  '<h1>Garden notes</h1>',
  '<p>The <strong>garden</strong> grows what you plant in it.</p>',
  '<ul><li><p>Water the garden at dusk.</p></li><li><p>Ask the gardener about the kale.</p></li></ul>',
  '<p>Leave the garden to rest in winter.</p>',
].join('');

const IMAGE = 'https://assets.dxos.org/brand/backgrounds/cards/echo-1x.svg';

/** Stands in for the app's file store: every file is stored as the same image. */
const uploadImage: ImageUpload = async () => IMAGE;

/** The markdown toolbar with the image picker its host adds. */
const MarkdownToolbar = ({ onUpload }: { onUpload: ImageUpload }) => {
  const { controller } = useEditorContext('MarkdownToolbar');
  const getView = useCallback(() => controller?.view ?? null, [controller]);
  const [picking, setPicking] = useState(false);
  return (
    <>
      <Editor.Toolbar alwaysActive onImage={() => setPicking(true)} />
      <MarkdownImagePicker getView={getView} open={picking} onClose={() => setPicking(false)} onUpload={onUpload} />
    </>
  );
};

type StoryProps = {
  readOnly?: boolean;
  onUpload?: ImageUpload;
};

/** Markdown on the left and rich text on the right; the same search in each. */
const DefaultStory = ({ readOnly, onUpload = uploadImage }: StoryProps) => {
  const themeMode = Hooks.useThemeMode();
  const [widgets, setWidgets] = useState<WidgetState[]>([]);
  const markdownExtensions = useMemo(
    () => [
      createEditorExtensions({ search: true, readOnly, lineWrapping: true }),
      createThemeExtensions({ themeMode, slots: { scroller: { className: 'p-4' } } }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      widgetHost({ setWidgets }),
      markdownTableEditor(),
    ],
    [themeMode, readOnly],
  );
  const documentExtensions = useMemo(() => [createBasicExtensions({ tables: true }), tableEditor()], []);

  return (
    <Layout.Grid cols={2} grow classNames='bg-base-surface text-fg'>
      <Editor.Root widgets={widgets}>
        <Panel.Root classNames='border-e border-separator' data-testid='markdown'>
          <Panel.Header>
            <MarkdownToolbar onUpload={onUpload} />
          </Panel.Header>
          <Panel.Body asChild>
            <Editor.View initialValue={markdown} extensions={markdownExtensions} />
          </Panel.Body>
          <Editor.Blocks />
        </Panel.Root>
      </Editor.Root>
      <DocumentEditor.Root>
        <Panel.Root data-testid='rich-text'>
          <Panel.Header>
            <DocumentEditor.Toolbar alwaysActive />
          </Panel.Header>
          <Panel.Body classNames='flex flex-col'>
            <DocumentEditor.View
              initialValue={html}
              extensions={documentExtensions}
              readOnly={readOnly}
              onImageUpload={onUpload}
            />
          </Panel.Body>
        </Panel.Root>
      </DocumentEditor.Root>
    </Layout.Grid>
  );
};

const meta = {
  title: 'ui/react-ui-document/Search',
  render: DefaultStory,
  decorators: [withTheme(), withRegistry, withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations, ...editorTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<StoryProps>;

/** Search with the toolbar's magnifying glass or Cmd-F, in either format. */
export const Default: Story = {};

type Pane = {
  testId: string;
  /** The toolbar's button that opens the search. */
  open: string;
  /** The highlighted matches, and the selected one. */
  matches: string;
  current: string;
  /** The element that holds the text. */
  text: string;
};

const panes: Pane[] = [
  {
    testId: 'markdown',
    open: 'editor.toolbar.search',
    matches: '.cm-searchMatch',
    current: '.cm-searchMatch-selected',
    text: '.cm-content',
  },
  {
    testId: 'rich-text',
    open: 'document.toolbar.search',
    matches: '.dx-search-match',
    current: '.dx-search-match[data-current="1"]',
    text: 'wg-content',
  },
];

/** Opens a pane's search and gives the means to drive it, which are the same for both. */
const openPane = async (canvasElement: HTMLElement, pane: Pane) => {
  const element = await within(canvasElement).findByTestId(pane.testId);
  const canvas = within(element);
  await userEvent.click(await canvas.findByTestId(pane.open));
  const bar = await canvas.findByTestId('editor.search');
  const field = within(bar).getByRole('textbox', { name: 'Search' });
  await waitFor(() => expect(field).toHaveFocus());
  return {
    bar: within(bar),
    field,
    count: () => within(bar).getByTestId('editor.search.count').textContent,
    matches: () => element.querySelectorAll(pane.matches).length,
    current: () => element.querySelector(pane.current)?.textContent,
    text: () => element.querySelector<HTMLElement>(pane.text),
    isOpen: () => canvas.queryByTestId('editor.search') !== null,
  };
};

/**
 * Test, in each format:
 * 1. The toolbar's button opens the search with its field focused; typing counts the matches and selects the first.
 * 2. Enter and Shift-Enter step through the matches and round, and the field keeps the focus.
 * 3. Match case, whole words and regular expressions narrow the matches; a malformed expression is marked invalid.
 * 4. Escape closes the search, drops the highlights and focuses the text.
 */
export const Find: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { bar, field, count, matches, current, text, isOpen } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      await expect(matches()).toBe(5);
      await expect(current()).toBe('Garden');

      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(count()).toBe('2 of 5'));
      await userEvent.keyboard('{Shift>}{Enter}{Enter}{/Shift}');
      await waitFor(() => expect(count()).toBe('5 of 5'));
      await expect(field).toHaveFocus();

      await userEvent.click(bar.getByTestId('editor.search.caseSensitive'));
      await waitFor(() => expect(matches()).toBe(4));
      await userEvent.click(bar.getByTestId('editor.search.wholeWord'));
      await waitFor(() => expect(matches()).toBe(3));
      await userEvent.click(bar.getByTestId('editor.search.wholeWord'));

      await userEvent.click(bar.getByTestId('editor.search.regexp'));
      await userEvent.clear(field);
      await userEvent.type(field, 'garden(er');
      await waitFor(() => expect(count()).toBe('Invalid expression'));
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await userEvent.type(field, ')');
      await waitFor(() => expect(count()).toBe('1 of 1'));
      await expect(field).not.toHaveAttribute('aria-invalid');

      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(isOpen()).toBe(false));
      await expect(matches()).toBe(0);
      await waitFor(() => expect(text()).toHaveFocus());
    }
  },
};

/** Test: in each format, a match in a heading is marked over the full height of its text, not that of body text. */
export const Heading: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { field, count, text } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      const [heading, body] = Array.from(text()?.querySelectorAll(pane.matches) ?? [], (match) => ({
        height: match.getBoundingClientRect().height,
        fontSize: parseFloat(getComputedStyle(match).fontSize),
      }));
      await expect(heading.fontSize).toBeGreaterThan(body.fontSize);
      await expect(heading.height).toBeGreaterThan(heading.fontSize);
    }
  },
};

/**
 * Test, in each format:
 * 1. Enter in the replacement field replaces the selected match and selects the next.
 * 2. Replace all changes the rest, and keeps the marks of the text it replaces.
 */
export const Replace: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { bar, field, count, text } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      await userEvent.type(bar.getByRole('textbox', { name: 'Replace' }), 'Orchard{Enter}');
      await waitFor(() => expect(count()).toBe('1 of 4'));
      await expect(text()?.textContent).toContain('Orchard notes');
      await userEvent.click(bar.getByTestId('editor.search.replace-all'));
      await waitFor(() => expect(count()).toBe('No results'));
      await expect(text()?.textContent).toContain('Ask the Orcharder');
    }
    await expect(canvasElement.querySelector('wg-content strong')?.textContent).toBe('Orchard');
  },
};

/** Test: a document that cannot be edited is searched, and offers no replacement. */
export const ReadOnly: Story = {
  tags: ['test'],
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    for (const pane of panes) {
      const { bar, field, count } = await openPane(canvasElement, pane);
      await userEvent.type(field, 'garden');
      await waitFor(() => expect(count()).toBe('1 of 5'));
      await expect(bar.queryByRole('textbox', { name: 'Replace' })).toBeNull();
    }
    // The view mode is not read-only here: the toolbar goes by the editor's own state.
    const toolbar = within(within(canvasElement).getByTestId('markdown'));
    for (const name of ['image', 'strong', 'table']) {
      await expect(toolbar.getByTestId(`editor.toolbar.${name}`)).toBeDisabled();
    }
  },
};

/** Puts the caret in a text: Wordgard takes it from the document's selection, which a synthetic click does not move. */
const placeCaret = async (element: HTMLElement) => {
  element.closest<HTMLElement>('[contenteditable="true"]')?.focus();
  element.ownerDocument.getSelection()?.collapse(element.firstChild, 5);
  await new Promise((resolve) => setTimeout(resolve, 200));
};

/** The names of a toolbar's buttons, less those only one format has: underline, and the task list. */
const buttonNames = (toolbar: HTMLElement) =>
  Array.from(toolbar.querySelectorAll('button'), (button) => button.getAttribute('aria-label')).filter(
    (name) => name !== 'Underline' && name !== 'Task list',
  );

/**
 * Test, in each format, with the toolbar's buttons:
 * 1. The toolbar offers the same buttons, in the same order.
 * 2. Table inserts a table after the paragraph the caret is in; Undo takes it out, and Redo puts it back.
 * 3. Code block makes the paragraph a code block, and pressed again a paragraph.
 * 4. Image opens the same form, which takes an address or a file and inserts the image.
 */
export const Toolbar: Story = {
  tags: ['test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const names: (string | null)[][] = [];
    for (const { testId, prefix, text, code } of [
      { testId: 'markdown', prefix: 'editor', text: '.cm-content', code: '.cm-codeblock-line' },
      { testId: 'rich-text', prefix: 'document', text: 'wg-content', code: 'pre' },
    ]) {
      const element = await canvas.findByTestId(testId);
      const pane = within(element);
      const button = (id: string) => pane.getByTestId(`${prefix}.toolbar.${id}`);
      const count = (selector: string) => element.querySelectorAll(`${text} ${selector}`).length;
      await pane.findByTestId(`${prefix}.toolbar.undo`);
      names.push(buttonNames(pane.getByRole('toolbar')));

      await placeCaret(pane.getByText('Leave the garden to rest in winter.'));
      await expect(button('undo')).toBeDisabled();
      await userEvent.click(button('table'));
      await waitFor(() => expect(count('[data-testid="table-editor"]')).toBe(1));
      await waitFor(() => expect(button('undo')).toBeEnabled());
      await userEvent.click(button('undo'));
      await waitFor(() => expect(count('[data-testid="table-editor"]')).toBe(0));
      await waitFor(() => expect(button('redo')).toBeEnabled());
      await userEvent.click(button('redo'));
      await waitFor(() => expect(count('[data-testid="table-editor"]')).toBe(1));
      await waitFor(() => expect(button('undo')).toBeEnabled());
      await userEvent.click(button('undo'));
      await waitFor(() => expect(count('[data-testid="table-editor"]')).toBe(0));

      await placeCaret(pane.getByText('Leave the garden to rest in winter.'));
      await userEvent.click(button('codeblock'));
      await waitFor(() => expect(count(code)).toBeGreaterThan(0));
      await userEvent.click(button('codeblock'));
      await waitFor(() => expect(count(code)).toBe(0));

      await waitFor(() => expect(button('image')).toBeEnabled());
      await userEvent.click(button('image'));
      const source = await body.findByLabelText(/Image source/);
      await waitFor(() => expect(source).toHaveFocus());
      await expect(body.getByLabelText('Alternative text')).toBeVisible();
      await userEvent.click(body.getByRole('button', { name: 'Upload image' }));
      const input = body.getByTestId('document.image-form').querySelector<HTMLInputElement>('input[type="file"]');
      await expect(input).not.toBeNull();
      if (input) {
        await userEvent.upload(input, new File(['image'], 'echo.png', { type: 'image/png' }));
      }
      await waitFor(() => expect(source).toHaveValue(IMAGE));
      await expect(body.getByLabelText('Alternative text')).toHaveValue('echo');
      await userEvent.click(body.getByTestId('save-button'));
      await waitFor(() => expect(count(`img[src="${IMAGE}"]`)).toBe(1));
      await waitFor(() => expect(body.queryByTestId('document.image-form')).toBeNull());
    }
    await expect(names[0]).toEqual(names[1]);
  },
};

let pendingUpload = Promise.withResolvers<string>();

/**
 * Test, in markdown:
 * 1. `Mod-Enter` does not save while a file is uploading, and saves once it has its address.
 * 2. An image that a peer replaces while its form is open is not overwritten, and one that is gone is not put back.
 * 3. An edit of one of two images with the same address does not move to the other.
 */
export const ImageChanges: Story = {
  tags: ['test'],
  args: { onUpload: () => pendingUpload.promise },
  beforeEach: () => {
    pendingUpload = Promise.withResolvers<string>();
  },
  play: async ({ canvasElement }) => {
    const pane = await within(canvasElement).findByTestId('markdown');
    const body = within(canvasElement.ownerDocument.body);
    const content = await waitFor(() => {
      const element = pane.querySelector<HTMLElement>('.cm-content');
      if (!element) {
        throw new Error('The editor is not ready.');
      }
      return element;
    });
    const view = EditorView.findFromDOM(content);
    if (!view) {
      throw new Error('The editor is not ready.');
    }
    const openForm = async () => {
      await userEvent.click(await within(pane).findByTestId('editor.toolbar.image'));
      const form = await body.findByTestId('document.image-form');
      await waitFor(() => expect(body.getByLabelText(/Image source/)).toHaveFocus());
      return form;
    };
    const closed = () => waitFor(() => expect(body.queryByTestId('document.image-form')).toBeNull());
    const image = (name: string) => `![${name}](https://example.com/${name}.png)`;

    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '' } });
    const form = await openForm();
    await userEvent.type(body.getByLabelText(/Image source/), 'https://example.com/typed.png');
    await userEvent.click(body.getByRole('button', { name: 'Upload image' }));
    const input = form.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) {
      throw new Error('The form has no file input.');
    }
    await userEvent.upload(input, new File(['image'], 'echo.png', { type: 'image/png' }));
    await waitFor(() => expect(body.getByTestId('save-button')).toBeDisabled());
    body.getByLabelText('Alternative text').focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await expect(body.getByTestId('document.image-form')).toBeVisible();
    await expect(view.state.doc.toString()).toBe('');
    pendingUpload.resolve(IMAGE);
    await waitFor(() => expect(body.getByLabelText(/Image source/)).toHaveValue(IMAGE));
    await waitFor(() => expect(body.getByTestId('save-button')).toBeEnabled());
    body.getByLabelText('Alternative text').focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await closed();
    await expect(view.state.doc.toString()).toBe(`![echo](${IMAGE})`);

    for (const change of [image('b'), '']) {
      const doc = image('a');
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc }, selection: { anchor: 3 } });
      await openForm();
      view.dispatch({ changes: { from: 0, to: doc.length, insert: change } });
      await userEvent.type(body.getByLabelText('Alternative text'), 'mine');
      await userEvent.click(body.getByTestId('save-button'));
      await closed();
      await expect(view.state.doc.toString()).toBe(change);
    }

    // An image by reference has no address of its own to edit, and is not broken up by a new one.
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '![a][b]' }, selection: { anchor: 3 } });
    await openForm();
    await userEvent.type(body.getByLabelText(/Image source/), 'https://example.com/c.png');
    await userEvent.click(body.getByTestId('save-button'));
    await closed();
    await expect(view.state.doc.toString()).toBe('![a][b]![](https://example.com/c.png)');

    // Two images with one address: each edit is of the image it was opened on.
    const twin = image('a');
    for (const { caret, expected } of [
      { caret: 3, expected: twin },
      { caret: twin.length + 3, expected: twin.replace('[a]', '[amine]') },
    ]) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: twin + twin },
        selection: { anchor: caret },
      });
      await openForm();
      view.dispatch({ changes: { from: 0, to: twin.length, insert: '' } });
      await userEvent.type(body.getByLabelText('Alternative text'), 'mine');
      await userEvent.click(body.getByTestId('save-button'));
      await closed();
      await expect(view.state.doc.toString()).toBe(expected);
    }
  },
};
