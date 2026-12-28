//
// Copyright 2025 DXOS.org
//

import { EditorView as CodeMirrorView } from '@codemirror/view';
import { type Decorator, type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { createObject } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import { random } from '@dxos/random';
import { withAttention } from '@dxos/react-ui-attention/testing';
import * as Hooks from '@dxos/react-ui/Hooks';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import {
  type WidgetState,
  automerge,
  comments,
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  documentId,
  widgetHost,
} from '@dxos/ui-editor';
import { type Comment } from '@dxos/ui-editor/types';

import { translations } from '#translations';

import { createMenuGroup } from '../EditorMenuProvider/index.ts';
import { tableEditor } from '../TableEditor/index.ts';
import { Editor, type EditorViewProps } from './Editor.tsx';

random.seed(1234);

const initialValue = ['# Blue Monday', '', 'How does it **feel**?', ''].join('\n');

const items = random.helpers.multiple(random.commerce.productName, { count: 10 }).sort();

const withExtensions: Decorator<EditorViewProps> = (Story, { args }) => {
  const themeMode = Hooks.useThemeMode();
  const extensions = useMemo(
    () => [
      createBasicExtensions(),
      createThemeExtensions({ themeMode, slots: { scroller: { className: 'px-4 py-2' } } }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      automerge(Doc.createAccessor(createObject(Text.make({ content: args.initialValue })), ['content'])),
    ],
    [themeMode],
  );

  return <Story args={{ ...args, extensions }} />;
};

const meta = {
  title: 'ui/react-ui-editor/Editor',
  component: Editor.View,
  decorators: [withExtensions, withTheme(), withLayout({ layout: 'column' }), withAttention()],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
  args: {
    initialValue,
  },
} satisfies Meta<typeof Editor.View>;

export default meta;

type Story = StoryObj<EditorViewProps>;

export const Default: Story = {
  render: (args) => (
    <Editor.Root>
      <Editor.View {...args} />
    </Editor.Root>
  ),
};

export const WithToolbar: Story = {
  render: (args) => (
    <Editor.Root>
      <Editor.Toolbar />
      <Editor.View {...args} />
    </Editor.Root>
  ),
};

export const WithPopover: Story = {
  render: (args) => (
    <Editor.Root trigger={['@']} getMenu={({ text }) => [createMenuGroup({ items, filter: text })]}>
      <Editor.Content>
        <Editor.Toolbar />
        <Editor.View {...args} />
      </Editor.Content>
    </Editor.Root>
  ),
};

/** An editor at the end of a box that its floating toolbar must not leave. */
const FloatingStory = (args: EditorViewProps) => {
  const [boundary, setBoundary] = useState<HTMLDivElement | null>(null);
  return (
    <div className='size-full p-4 pe-24'>
      <div
        ref={setBoundary}
        className='flex justify-end pt-16 border border-separator'
        data-testid='editor.story.boundary'
      >
        <div className='w-32 h-20 border border-separator'>
          <Editor.Root>
            <Editor.View {...args} />
            <Editor.FloatingToolbar boundary={boundary} showSearch={false} />
          </Editor.Root>
        </div>
      </div>
    </div>
  );
};

/**
 * The floating toolbar of an editor that stands at the end of the box the toolbar has room in.
 *
 * Test:
 * 1. Click in the editor: the toolbar appears, and ends where the box ends, not where the window does.
 * 2. Press Bold: the caret is still in the editor.
 * 3. Open the heading menu and press Escape: the caret is in the editor again.
 */
export const Floating: Story = {
  render: FloatingStory,
  args: {
    initialValue: 'Monday',
  },
};

/** An editor whose comments are kept in the story, so that the toolbar offers to add one. */
const SelectionStory = ({ extensions: extensionsProp, ...args }: EditorViewProps) => {
  // Stable, since the editor is built anew for other extensions.
  const extensions = useMemo(() => {
    let current: Comment[] = [];
    let update = () => {};
    return [
      extensionsProp ?? [],
      documentId.of('story'),
      comments({
        id: 'story',
        getComments: () => current,
        subscribe: (sink) => {
          update = sink;
          return () => {};
        },
        onCreate: ({ cursor }) => {
          current = [...current, { id: `comment-${current.length + 1}`, cursor }];
          update();
        },
      }),
    ];
  }, [extensionsProp]);

  return (
    <Editor.Root>
      <Editor.View {...args} extensions={extensions} />
      <Editor.SelectionToolbar />
    </Editor.Root>
  );
};

/** Select text with the pointer or the keyboard: add comment, bold, italic and link appear beside it. */
export const SelectionToolbar: Story = {
  render: SelectionStory,
};

/** What a selector finds under `root`, once it is there. */
const find = <T extends HTMLElement>(root: ParentNode, selector: string): Promise<T> =>
  waitFor(() => {
    const element = root.querySelector<T>(selector);
    if (!element) {
      throw new Error(`Not found: ${selector}`);
    }
    return element;
  });

export const FloatingTest: Story = {
  ...Floating,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    const content = await canvas.findByRole('textbox');
    const inEditor = () => content.contains(document.activeElement);
    await userEvent.click(content);
    const toolbar = await body.findByTestId('editor.floating-toolbar');
    const strong = await within(toolbar).findByTestId('editor.toolbar.strong');
    const heading = await find(toolbar, '[aria-haspopup="menu"]');

    // 1. The editor is narrower than the toolbar, which the window has room for and the box has not.
    const bounds = canvas.getByTestId('editor.story.boundary').getBoundingClientRect();
    await waitFor(() => expect(toolbar).toBeVisible());
    await expect(window.innerWidth - bounds.right).toBeGreaterThan(content.getBoundingClientRect().width);
    await waitFor(() => expect(toolbar.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right));
    await expect(toolbar.getBoundingClientRect().left).toBeGreaterThanOrEqual(bounds.left);

    // 2. A press with the pointer leaves the focus in the editor.
    await userEvent.click(strong);
    await waitFor(() => expect(content.textContent).toContain('**'));
    await expect(inEditor()).toBe(true);

    // 3. The keyboard's focus stays on the button it is put on, and goes back to the text when the button is used.
    strong.focus();
    await expect(document.activeElement).toBe(strong);
    const before = content.textContent;
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(content.textContent).not.toBe(before));
    await expect(inEditor()).toBe(true);

    // 4. A button that opens a menu keeps the focus for its menu, which gives it back to the text as it closes.
    heading.focus();
    await expect(document.activeElement).toBe(heading);
    await userEvent.keyboard('{Enter}');
    const menu = await body.findByRole('menu');
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(inEditor()).toBe(true));
    await expect(toolbar).toBeVisible();

    // 5. So does a menu opened with the pointer, when an item of it is chosen.
    await userEvent.click(heading);
    await userEvent.click(await find(await body.findByRole('menu'), '[role^="menuitem"]:nth-child(2)'));
    await waitFor(() => expect(content.textContent).toContain('# '));
    await waitFor(() => expect(inEditor()).toBe(true));
  },
};

/** The toolbar shows the formatting at the caret from the start, before the document or the selection has changed. */
export const FormattingTest: Story = {
  ...WithToolbar,
  play: async ({ canvasElement }) => {
    const heading = await find(canvasElement, '[role="toolbar"] [aria-haspopup="menu"]');
    // The document starts with a heading, where the caret is.
    await waitFor(() =>
      expect(heading.querySelector('[data-icon]')?.getAttribute('data-icon')).toBe('ph--text-h-one--regular'),
    );
  },
};

/** An editor whose tables are edited in place, beside its markdown as each edit leaves it. */
const TableStory = ({ extensions: provided, ...args }: EditorViewProps) => {
  const [widgets, setWidgets] = useState<WidgetState[]>([]);
  const [source, setSource] = useState(args.initialValue ?? '');
  const extensions = useMemo(
    () => [
      provided ?? [],
      widgetHost({ setWidgets }),
      tableEditor(),
      CodeMirrorView.updateListener.of((update) => {
        if (update.docChanged) {
          setSource(update.state.doc.toString());
        }
      }),
    ],
    [provided],
  );
  return (
    <Editor.Root widgets={widgets}>
      <Editor.Content>
        <Editor.Toolbar alwaysActive />
        <div className='grid grid-cols-2 overflow-hidden'>
          <Editor.View {...args} extensions={extensions} />
          <pre data-testid='editor.story.source' className='overflow-auto p-4 font-mono text-xs'>
            {source}
          </pre>
        </div>
        <Editor.Blocks />
      </Editor.Content>
    </Editor.Root>
  );
};

/**
 * A table made from the toolbar.
 *
 * Test:
 * 1. Click in the empty document and press the toolbar's table button: a table of empty cells is drawn.
 * 2. The caret is in the table's first cell: type a word, and it is the first heading of the table's markdown.
 */
export const Table: Story = {
  render: TableStory,
  args: {
    initialValue: '',
  },
};

export const TableTest: Story = {
  ...Table,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const source = () => canvas.getByTestId('editor.story.source').textContent ?? '';
    await userEvent.click(await canvas.findByRole('textbox'));
    // 1. The press takes the focus to the button, and the table takes it from there.
    await userEvent.click(await find(canvasElement, '[aria-label="Insert table"]:enabled'));
    await waitFor(() => expect(source()).toContain('| --- | --- | --- |'));
    const first = await find(canvasElement, '[data-table-cell="r0c0"]');
    await waitFor(() => expect(document.activeElement).toBe(first));
    // 2. What is typed is the cell's, and is written as the cell is left.
    await userEvent.keyboard('Fruit{Tab}');
    await waitFor(() => expect(source().split('\n')[0]).toMatch(/^\| Fruit +\|/));
    await expect(document.activeElement).toBe(canvasElement.querySelector('[data-table-cell="r0c1"]'));
  },
};

/**
 * Test:
 * 1. Selected text shows the toolbar beside it.
 * 2. Bold keeps the selection, and so the toolbar.
 * 3. Escape closes it, and it stays closed; the next selection opens it again. Pressed on one of its buttons, it gives
 *    the focus back to the text.
 * 4. Add comment highlights the selected words, and closes it with the selection.
 */
export const SelectionToolbarTest: Story = {
  ...SelectionToolbar,
  play: async ({ canvasElement }) => {
    const body = within(document.body);
    const content = await within(canvasElement).findByRole('textbox');
    const view = CodeMirrorView.findFromDOM(content);
    if (!view) {
      throw new Error('Missing editor.');
    }
    const shown = () => body.queryByTestId('editor.selection-toolbar');
    const select = (text: string) => {
      const from = view.state.doc.toString().indexOf(text);
      view.dispatch({ selection: { anchor: from, head: from + text.length } });
    };

    view.focus();
    await expect(shown()).toBeNull();
    select('does');
    await waitFor(() => expect(shown()).toBeVisible());

    await userEvent.click(body.getByTestId('editor.toolbar.strong'));
    await waitFor(() => expect(view.state.doc.toString()).toContain('**does**'));
    await expect(shown()).toBeVisible();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(shown()).toBeNull());
    select('Monday');
    await waitFor(() => expect(shown()).toBeVisible());

    body.getByTestId('editor.toolbar.strong').focus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(shown()).toBeNull());
    await expect(content).toHaveFocus();
    // Long enough for the focus moving back to have opened it again.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(shown()).toBeNull();

    // The browser reports a selection late, so the one that Escape closed can be reported after it.
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(shown()).toBeNull();

    select('does');
    await waitFor(() => expect(shown()).toBeVisible());
    select('Monday');
    await waitFor(() => expect(shown()).toBeVisible());

    await userEvent.click(body.getByTestId('editor.toolbar.comment'));
    await waitFor(() => expect(content.querySelector('.cm-comment')).toHaveTextContent('Monday'));
    await waitFor(() => expect(shown()).toBeNull());
  },
};
