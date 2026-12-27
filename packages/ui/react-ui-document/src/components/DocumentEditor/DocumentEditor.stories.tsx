//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useEffect, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Command, enter, insertText } from 'wordgard/command';
import { Plot } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { GardSelection, GardState } from 'wordgard/state';

import { translations as editorTranslations } from '@dxos/react-ui-editor/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { type ThemeMode } from '@dxos/ui-types';

import { translations } from '#translations';

import { type BasicExtensionsOptions, createBasicExtensions } from '../../extensions/index.ts';
import { useDocumentEditor } from '../../hooks/index.ts';
import { MAX_GRID_COLUMNS, MAX_GRID_ROWS, fromMarkdownTable } from '../../model/index.ts';
import { toHtml } from '../../util/index.ts';
import { type DocumentToolbarFeatures } from '../DocumentToolbar/index.ts';
import { tableEditor } from '../TableWidget/index.ts';
import { DocumentEditor, type DocumentEditorController, type DocumentEditorViewProps } from './DocumentEditor.tsx';
import { formatHtml } from './testing.ts';

/** Published brand art (a mirror of `@dxos/brand`'s backgrounds). */
const BACKGROUNDS = 'https://assets.dxos.org/brand/backgrounds';

const content = {
  document: [
    '<h1>A garden for words</h1>',
    '<p>Wordgard is a <strong>schema-driven</strong> rich text editor. Documents are <em>structured</em>, so ',
    'the editor only produces content the schema allows. Visit <a href="https://wordgard.net">wordgard.net</a>.</p>',
    '<h2>Lists</h2>',
    '<ul><li><p>Paragraphs, headings and quotes.</p></li><li><p>Bullet and ordered lists.</p></li></ul>',
    '<ol><li><p>Undo history.</p></li><li><p>Menus, dialogs and key bindings.</p></li></ol>',
    '<blockquote><p>The garden grows what you plant in it.</p></blockquote>',
    '<p>Inline <code>code</code>, <u>underline</u> and <s>strikethrough</s>.</p>',
  ].join(''),
  tables: [
    '<h2>Harvest</h2>',
    '<table><tr><th>Crop</th><th>Season</th><th>Yield</th></tr>',
    '<tr><td>Tomatoes</td><td>Summer</td><td>12kg</td></tr>',
    '<tr><td>Kale</td><td>Winter</td><td>4kg</td></tr></table>',
    '<p>Use the table menu in the toolbar to insert a table or change the current one.</p>',
  ].join(''),
  images: [
    '<h2>Images</h2>',
    `<figure style="text-align: center"><img src="${BACKGROUNDS}/cards/echo-2x.svg" alt="ECHO" style="width: 320px"></figure>`,
    `<p>Inline images sit in the text: <img src="${BACKGROUNDS}/cards/halo-1x.svg" alt="HALO" style="width: 48px"> `,
    `and <img src="${BACKGROUNDS}/cards/mesh-1x.svg" alt="MESH" style="width: 48px">.</p>`,
    `<figure><img src="${BACKGROUNDS}/bg-echo-center.svg" alt="ECHO background" style="width: 480px"></figure>`,
    '<p>Select an image and use the image button to change its source, text, style or width.</p>',
  ].join(''),
  code: [
    '<h2>Code blocks</h2>',
    '<pre data-language="typescript"><code>const greet = (name: string): string => {\n  // Say hello.\n  return `Hello, ${name}!`;\n};</code></pre>',
    '<pre data-language="python"><code>def greet(name):\n    """Say hello."""\n    return f"Hello, {name}!"</code></pre>',
  ].join(''),
  long: Array.from(
    { length: 30 },
    (_, index) => `<p>Paragraph ${index + 1}: the quick brown fox jumps over the lazy dog.</p>`,
  ).join(''),
};

type StoryProps = Omit<DocumentEditorViewProps, 'extensions'> & {
  options?: BasicExtensionsOptions;
  /** Draws tables with the grid table editor (see `tableEditor`). */
  grid?: boolean;
  toolbar?: boolean | DocumentToolbarFeatures;
};

/** The editor (with its toolbar) on the left, and the document it produces, as HTML, on the right. */
const DefaultStory = ({ options, grid, toolbar = true, ...props }: StoryProps) => {
  const extensions = useMemo(() => [createBasicExtensions(options), grid ? tableEditor() : []], [options, grid]);
  const [controller, setController] = useState<DocumentEditorController | null>(null);
  const [html, setHtml] = useState<string>();
  useEffect(() => {
    setHtml(controller?.getHtml());
  }, [controller]);

  return (
    <div className='grid grid-cols-2 size-full overflow-hidden bg-base-surface text-fg'>
      <DocumentEditor.Root>
        <div className='flex flex-col overflow-hidden border-e border-separator'>
          {toolbar && (
            <DocumentEditor.Toolbar
              alwaysActive
              classNames='border-b border-separator'
              {...(toolbar === true ? {} : toolbar)}
            />
          )}
          <DocumentEditor.View {...props} extensions={extensions} onChange={setHtml} ref={setController} />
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

/** The toolbar buttons shown as pressed: a toggle and a toggle group's item mark it differently. */
const pressedButtons = (canvasElement: HTMLElement) =>
  [
    ...canvasElement.querySelectorAll(
      '[data-testid^="document.toolbar."]:is([aria-pressed="true"], [aria-checked="true"], [data-state="on"])',
    ),
  ].map((button) => button.getAttribute('data-testid'));

const meta = {
  title: 'ui/react-ui-document/DocumentEditor',
  component: DocumentEditor.View,
  render: DefaultStory,
  decorators: [withTheme(), withRegistry, withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations, ...editorTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<StoryProps>;

/** Full schema with the toolbar, undo history and key binding help (Shift-Ctrl-/). */
export const Default: Story = {
  args: {
    initialValue: content.document,
    options: { label: 'Document' },
  },
};

/** Basic schema (paragraphs, headings, strong, emphasis, links): the toolbar offers only what the schema supports. */
export const Minimal: Story = {
  args: {
    options: { schema: 'basic', placeholder: 'Start writing…' },
    autoFocus: true,
  },
};

/** Inline schema: the document is a single textblock, like a rich text input field. */
export const Inline: Story = {
  args: {
    options: { schema: 'inline', placeholder: 'Write a caption…' },
  },
};

/**
 * Block and inline images from the published brand art; the image button edits the selected one.
 *
 * Test:
 * 1. Each image keeps the width written in the HTML.
 * 2. Images are laid out inline, so a figure's alignment applies and the resize handle shown on hover moves nothing.
 * 3. With an image selected, no mark, list or quote toggle shows as pressed.
 */
export const Images: Story = {
  args: {
    initialValue: content.images,
  },
  play: async ({ canvasElement }) => {
    const images = () => [...canvasElement.querySelectorAll<HTMLImageElement>('wg-content img')];
    await waitFor(() => expect(images()).toHaveLength(4));
    await waitFor(() =>
      expect(images().map((image) => Math.round(image.getBoundingClientRect().width))).toEqual([320, 48, 48, 480]),
    );
    for (const image of images()) {
      await expect(getComputedStyle(image).display).toBe('inline');
    }
    const [image] = images();
    const frame = image.parentElement?.getBoundingClientRect();
    const box = image.getBoundingClientRect();
    await expect(frame && Math.abs(box.left - frame.left - (frame.right - box.right))).toBeLessThan(2);

    // A synthetic click moves no DOM selection, so the image is selected as a pointer selection would.
    const root = image.closest('wordgard-editor');
    const figure = image.closest('figure');
    const editor = root && Wordgard.findFromDOM(root);
    const found = figure && editor?.nodeFromDOM(figure);
    await expect(found).toBeTruthy();
    if (editor && found) {
      editor.dispatch({ selection: GardSelection.node(found.pos, found.node) });
    }
    await waitFor(() => expect(canvasElement.querySelector('wg-content figure.wg-selected-node')).not.toBeNull());
    await expect(pressedButtons(canvasElement)).toEqual([]);
  },
};

/**
 * Test:
 * 1. Hovering an image draws the resize handle in its corner and moves nothing, whether the image is as wide as the
 *    page, in the middle of a line, or centered.
 */
export const ImageHover: Story = {
  tags: ['test'],
  args: {
    initialValue: `<p><img src="${BACKGROUNDS}/cards/echo-1x.svg" alt="Page-wide"></p>${content.images}`,
  },
  play: async ({ canvasElement }) => {
    const images = () => [...canvasElement.querySelectorAll<HTMLImageElement>('wg-content img')];
    const boxes = () => images().map((image) => JSON.stringify(image.getBoundingClientRect()));
    await waitFor(() => expect(images()).toHaveLength(5));
    await waitFor(() => expect(images().every((image) => image.complete && image.clientWidth > 0)).toBe(true));
    const before = boxes();
    for (const index of images().keys()) {
      await userEvent.hover(images()[index]);
      await waitFor(() => expect(images()[index].closest('.wg-resize-hover')).not.toBeNull());
      await expect(boxes()).toEqual(before);
      const image = images()[index].getBoundingClientRect();
      const handle = canvasElement.querySelector('.wg-resize-handle')?.getBoundingClientRect();
      await expect(handle && Math.abs(image.right - handle.right)).toBeLessThan(3);
      await expect(handle && Math.abs(image.bottom - handle.bottom)).toBeLessThan(3);
      await expect(handle?.height).toBeCloseTo(20, 0);
    }
  },
};

/** Tables with cell selection, merging and the toolbar's table menu. */
export const Tables: Story = {
  args: {
    initialValue: content.tables,
    options: { tables: true },
  },
};

/**
 * Tables drawn by the grid table editor of `@dxos/react-ui-editor`: type in a cell; its toolbar edits rows and columns.
 *
 * Test:
 * 1. Text typed in a cell is written to the document when the cell is left.
 * 2. The focus moves on to the next cell (the table keeps its element across the edit).
 * 3. Rows and columns the toolbar inserts are drawn in the grid as well as written to the document.
 * 4. The inserted row's or column's cell in the line of the cell that had the focus takes the focus.
 */
export const TableGrid: Story = {
  args: {
    initialValue: content.tables,
    options: { tables: true },
    grid: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const output = canvas.getByTestId('document.html');
    const table = await canvas.findByTestId('table-editor');
    const cell = await within(table).findByDisplayValue('Tomatoes');
    await userEvent.click(cell);
    await userEvent.keyboard('{End} (red)');
    await userEvent.keyboard('{Tab}');
    await waitFor(() => expect(output.textContent).toContain('Tomatoes (red)'));
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement).toHaveValue('Summer'));
    await expect(cell.isConnected).toBe(true);
    await expect(within(table).getByDisplayValue('Tomatoes (red)')).toBeInTheDocument();

    const body = within(canvasElement.ownerDocument.body);
    const cells = () => within(table).getAllByTestId('table-editor.cell');
    await userEvent.click(within(table).getByDisplayValue('Winter'));
    await userEvent.click(within(table).getByTestId('table-editor.row'));
    await userEvent.click(await body.findByTestId('table-editor.row.insert-before'));
    await waitFor(() => expect(output.textContent?.match(/<tr>/g)).toHaveLength(4));
    await waitFor(() => expect(cells()).toHaveLength(12));
    const active = () => canvasElement.ownerDocument.activeElement;
    await waitFor(() => expect(active()?.getAttribute('data-table-cell')).toBe('r2c1'));

    await userEvent.click(within(table).getByDisplayValue('Winter'));
    await userEvent.click(within(table).getByTestId('table-editor.column'));
    await userEvent.click(await body.findByTestId('table-editor.column.insert-after'));
    await waitFor(() => expect(output.textContent?.match(/<t[dh]>/g)).toHaveLength(16));
    await waitFor(() => expect(cells()).toHaveLength(16));
    await waitFor(() => expect(active()?.getAttribute('data-table-cell')).toBe('r3c2'));
  },
};

/** Code blocks with a language picker and syntax highlighting mapped onto the theme palette. */
export const Code: Story = {
  args: {
    initialValue: content.code,
    options: { codeHighlighting: true },
  },
};

/** Smart quotes, em dashes and ellipses as you type. */
export const Typography: Story = {
  args: {
    options: { typography: true, placeholder: 'Type "quotes", -- or ...' },
    autoFocus: true,
  },
};

/** Not editable: the toolbar is disabled. */
export const ReadOnly: Story = {
  args: {
    initialValue: content.document,
    readOnly: true,
  },
};

/**
 * A table edited while a change not yet drawn moves it: a peer inserts another table before it.
 *
 * Test:
 * 1. The cell's text is written to the table it was typed in, not to the one now at that table's old position.
 */
export const TableGridMoved: Story = {
  args: {
    initialValue: content.tables,
    options: { tables: true },
    grid: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const output = canvas.getByTestId('document.html');
    const table = await canvas.findByTestId('table-editor');
    const root = canvasElement.querySelector('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }

    const cell = await within(table).findByDisplayValue('Kale');
    await userEvent.click(cell);
    await userEvent.keyboard('{End} (curly)');
    const original = editor.state.doc.content.find((node) => node.name === 'Table');
    await expect(original).toBeInstanceOf(Plot);
    if (!(original instanceof Plot)) {
      return;
    }
    const other = fromMarkdownTable(
      {
        header: ['Crop', 'Season', 'Yield'],
        align: [],
        rows: [
          ['Tomatoes', 'Summer', '12kg'],
          ['Kale', 'Spring', '1kg'],
        ],
      },
      original,
    );
    // The insertion and the commit happen before the editor next draws.
    editor.dispatch({ changes: { from: 0, insert: [other] }, userEvent: 'input' });
    cell.blur();

    await waitFor(() => expect(output.textContent).toContain('Kale (curly)'));
    const html = output.textContent?.replace(/\s+/g, '') ?? '';
    await expect(html).toContain('<td>Kale</td><td>Spring</td>');
    await expect(html).toContain('<td>Kale(curly)</td><td>Winter</td>');
  },
};

/**
 * A read-only document's tables drawn with the grid.
 *
 * Test:
 * 1. Cells cannot be typed in, and nothing typed reaches the document.
 * 2. Tab in the last cell moves the focus on from the cells.
 */
export const ReadOnlyTableGrid: Story = {
  args: {
    initialValue: content.tables,
    options: { tables: true },
    grid: true,
    readOnly: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const output = canvas.getByTestId('document.html');
    const table = await canvas.findByTestId('table-editor');
    const cell = await within(table).findByDisplayValue('Tomatoes');
    await expect(cell).toHaveAttribute('readonly');
    const before = output.textContent;
    await userEvent.click(cell);
    await userEvent.keyboard('{End} (red){Tab}');
    await expect(within(table).queryByDisplayValue('Tomatoes (red)')).toBeNull();
    await expect(output.textContent).toBe(before);

    // Tab past the last cell moves the focus on, as the table cannot grow a row.
    await userEvent.click(await within(table).findByDisplayValue('4kg'));
    await userEvent.keyboard('{Tab}');
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement?.getAttribute('data-table-cell')).toBeFalsy());
    await expect(output.textContent).toBe(before);
  },
};

/**
 * Test:
 * 1. Text typed into a cell and not yet written is dropped when the document becomes read only: the cell shows the
 *    table's own text, and nothing typed reaches the document.
 */
export const ReadOnlyDraftTest: Story = {
  args: {
    initialValue: content.tables,
    options: { tables: true },
    grid: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const output = canvas.getByTestId('document.html');
    const table = await canvas.findByTestId('table-editor');
    const cell = await within(table).findByDisplayValue('Tomatoes');
    const before = output.textContent;
    await userEvent.click(cell);
    await userEvent.keyboard('{End} (red)');
    await expect(cell).toHaveValue('Tomatoes (red)');

    const root = canvasElement.querySelector('wordgard-editor');
    const editor = root && Wordgard.findFromDOM(root);
    editor?.dispatch({ effects: GardState.appendConfig.of(GardState.prec.highest(GardState.readOnly.of(true))) });
    await waitFor(() => expect(cell).toHaveAttribute('readonly'));
    await waitFor(() => expect(cell).toHaveValue('Tomatoes'));
    await userEvent.tab();
    await expect(output.textContent).toBe(before);
  },
};

/** Fills its container and scrolls internally. */
export const Scrolling: Story = {
  args: {
    initialValue: content.long,
  },
};

/** Fixed height (`height`) with internal scrolling. */
export const FixedHeight: Story = {
  args: {
    initialValue: content.long,
    height: 240,
  },
};

/** Every feature at once. */
export const Kitchen: Story = {
  args: {
    initialValue: content.document + content.tables + content.code,
    options: { tables: true, codeHighlighting: true, typography: true },
  },
};

const ThemePanel = ({ themeMode }: { themeMode: ThemeMode }) => {
  const extensions = useMemo(() => createBasicExtensions(), []);
  const { parentRef } = useDocumentEditor({ initialValue: content.document, extensions, themeMode });
  return (
    <div
      className={themeMode === 'dark' ? 'dark' : undefined}
      style={themeMode === 'light' ? { colorScheme: 'light' } : undefined}
    >
      <div className='flex flex-col h-full bg-base-surface text-fg' ref={parentRef} />
    </div>
  );
};

/** Light and dark side by side, independent of the global theme (uses the hook directly). */
export const LightAndDark: Story = {
  render: () => (
    <div className='grid grid-cols-2 size-full'>
      <ThemePanel themeMode='light' />
      <ThemePanel themeMode='dark' />
    </div>
  ),
};

/**
 * Test:
 * 1. Inserting text reports the document as HTML.
 * 2. The toolbar's Bold button marks the selection.
 * 3. Undo (Mod-z) reverts the formatting.
 */
export const EditTest: Story = {
  args: {
    options: { schema: 'basic' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const content = await canvas.findByRole('textbox');
    const output = canvas.getByTestId('document.html');
    await userEvent.click(content);

    // Inserted through the editor: Wordgard re-renders text after each input, which invalidates `userEvent`'s simulated selection.
    const root = content.closest('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }
    const { head } = editor.state.selection;
    Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Hello world', userEvent: 'input.type' });
    await waitFor(() => expect(output.textContent).toContain('<p>Hello world</p>'));

    // Select the paragraph's text, then make it bold from the toolbar.
    editor.dispatch({ selection: { anchor: head, head: head + 'Hello world'.length } });
    const strong = await canvas.findByTestId('document.toolbar.strong');
    await userEvent.click(strong);
    await waitFor(() => expect(output.textContent).toContain('<p><strong>Hello world</strong></p>'));

    const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${mod}>}z{/${mod}}`);
    await waitFor(() => expect(output.textContent).toContain('<p>Hello world</p>'));
  },
};

/**
 * Test:
 * 1. The block menu lists its styles by their translated names.
 * 2. Choosing a heading restyles the caret's paragraph, keeps the caret where it was and returns the focus to the text.
 */
export const BlockStyleTest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const content = await canvas.findByRole('textbox');
    const output = canvas.getByTestId('document.html');
    await userEvent.click(content);

    const root = content.closest('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }
    const { head } = editor.state.selection;
    Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Hello world', userEvent: 'input.type' });
    const caret = head + 'Hello'.length;
    editor.dispatch({ selection: { anchor: caret } });

    await userEvent.click(await canvas.findByTestId('document.toolbar.block'));
    await userEvent.click(await body.findByRole('menuitemradio', { name: /Heading 1/ }));
    await waitFor(() => expect(output.textContent).toContain('<h1>Hello world</h1>'));
    await waitFor(() => expect(content.contains(canvasElement.ownerDocument.activeElement)).toBe(true));
    await expect(editor.state.selection.head).toBe(caret);
  },
};

/**
 * Test:
 * 1. The toolbar's Link button opens the link form for the selection; saving links the text and leaves the caret after it.
 * 2. The toolbar's Image button opens the image form; saving inserts the image at the caret, at the width given.
 */
export const DialogsTest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const content = await canvas.findByRole('textbox');
    const output = canvas.getByTestId('document.html');
    await userEvent.click(content);

    const root = content.closest('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }
    const { head } = editor.state.selection;
    Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Hello world', userEvent: 'input.type' });
    editor.dispatch({ selection: { anchor: head + 6, head: head + 11 } });

    await userEvent.click(await canvas.findByTestId('document.toolbar.link'));
    const url = await body.findByLabelText('URL');
    await expect(body.getByLabelText('Label')).toHaveValue('world');
    await userEvent.type(url, 'https://dxos.org');
    await userEvent.click(body.getByTestId('save-button'));
    await waitFor(() => expect(output.textContent).toContain('<a href="https://dxos.org">world</a>'));

    // The image goes on a line of its own, after the text.
    const end = editor.state.selection.to;
    editor.dispatch({ selection: { anchor: end } });
    Command.dispatch(editor, enter);
    await userEvent.click(await canvas.findByTestId('document.toolbar.image'));
    const src = await body.findByLabelText(/Image source/);
    await userEvent.type(src, `${BACKGROUNDS}/cards/echo-1x.svg`);
    await userEvent.type(body.getByLabelText(/Width/), '240');
    await userEvent.click(body.getByTestId('save-button'));
    await waitFor(() =>
      expect(output.textContent?.replace(/\s+/g, ' ')).toContain(
        `world</a></p> <p> <img src="${BACKGROUNDS}/cards/echo-1x.svg" style="width: 240px"> </p>`,
      ),
    );
    const image = canvasElement.querySelector('wg-content img');
    await expect(image?.getBoundingClientRect().width).toBe(240);
  },
};

/**
 * Test:
 * 1. Text inserted before the link form's selection while the form is open (e.g., by a peer) does not move the link.
 */
export const DialogMovedTest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const content = await canvas.findByRole('textbox');
    const output = canvas.getByTestId('document.html');
    await userEvent.click(content);

    const root = content.closest('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }
    const { head } = editor.state.selection;
    Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Hello world', userEvent: 'input.type' });
    editor.dispatch({ selection: { anchor: head + 6, head: head + 11 } });

    await userEvent.click(await canvas.findByTestId('document.toolbar.link'));
    const url = await body.findByLabelText('URL');
    Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Big ', userEvent: 'input.type' });
    await waitFor(() => expect(output.textContent).toContain('Big Hello world'));
    await userEvent.type(url, 'https://dxos.org');
    await userEvent.click(body.getByTestId('save-button'));
    await waitFor(() => expect(output.textContent).toContain('Big Hello <a href="https://dxos.org">world</a>'));
  },
};

/**
 * Test:
 * 1. A widget's own elements keep their styles, while a document drawn inside the widget (e.g., an embedded editor)
 *    has the document's typography.
 */
export const NestedThemeTest: Story = {
  args: {
    initialValue: content.tables,
    options: { tables: true },
    grid: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByTestId('table-editor');
    const widget = table.closest('.wg-widget');
    await expect(widget).not.toBeNull();
    if (!widget) {
      return;
    }
    const own = document.createElement('h1');
    const nested = document.createElement('wg-content');
    const heading = document.createElement('h1');
    nested.append(heading);
    widget.append(own, nested);
    try {
      await expect(getComputedStyle(own).fontWeight).not.toBe('600');
      await expect(getComputedStyle(heading).fontWeight).toBe('600');
    } finally {
      own.remove();
      nested.remove();
    }
  },
};

/**
 * Test:
 * 1. Text deleted (e.g., by a peer) while the link form is open on it is not put back when the form is saved.
 */
export const DialogDeletedTest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const content = await canvas.findByRole('textbox');
    const output = canvas.getByTestId('document.html');
    await userEvent.click(content);

    const root = content.closest('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }
    const { head } = editor.state.selection;
    Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Hello world', userEvent: 'input.type' });
    editor.dispatch({ selection: { anchor: head + 6, head: head + 11 } });

    await userEvent.click(await canvas.findByTestId('document.toolbar.link'));
    const url = await body.findByLabelText('URL');
    editor.dispatch({ changes: { from: head + 5, to: head + 11 } });
    await waitFor(() => expect(output.textContent).toContain('<p>Hello</p>'));
    await userEvent.type(url, 'https://dxos.org');
    await userEvent.click(body.getByTestId('save-button'));
    await waitFor(() => expect(body.queryByLabelText('URL')).toBeNull());
    await expect(output.textContent).toContain('<p>Hello</p>');
    await expect(output.textContent).not.toContain('<a');
  },
};

/**
 * Test:
 * 1. A link that would run script is refused in the form, which stays open with what was typed.
 */
export const LinkValidationTest: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const content = await canvas.findByRole('textbox');
    const output = canvas.getByTestId('document.html');
    await userEvent.click(content);

    const root = content.closest('wordgard-editor');
    const editor = root ? Wordgard.findFromDOM(root) : null;
    await expect(editor).not.toBeNull();
    if (!editor) {
      return;
    }
    const { head } = editor.state.selection;
    Command.dispatch(editor, insertText, { from: head, to: head, insert: 'Hello world', userEvent: 'input.type' });
    editor.dispatch({ selection: { anchor: head + 6, head: head + 11 } });

    await userEvent.click(await canvas.findByTestId('document.toolbar.link'));
    const url = await body.findByLabelText('URL');
    await userEvent.type(url, 'javascript:alert(1)');
    await userEvent.click(body.getByTestId('save-button'));
    await expect(await body.findByRole('img', { name: 'Use an http, https or mailto link.' })).toBeInTheDocument();
    await expect(body.getByLabelText('URL')).toHaveValue('javascript:alert(1)');
    await expect(output.textContent).not.toContain('<a');
  },
};

/**
 * Test:
 * 1. The scroller, which takes the focus from a click below the text, shows the standard focus ring when a key is
 *    pressed, not the browser's.
 * 2. Escape in the text moves the focus out of it, to the scroller, which shows the ring.
 * 3. Enter on the scroller returns the focus to the text, with the caret where it was.
 */
export const ScrollerFocusTest: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('wg-scroller')).not.toBeNull());
    const scroller = canvasElement.querySelector<HTMLElement>('wg-scroller');
    const content = canvasElement.querySelector<HTMLElement>('wg-content');
    if (!scroller || !content) {
      return;
    }
    scroller.focus({ focusVisible: true });
    await expect(scroller.matches(':focus-visible')).toBe(true);
    const style = getComputedStyle(scroller);
    await expect(style.outlineStyle).toBe('none');
    await expect(style.boxShadow).toContain('inset');

    await userEvent.click(content);
    await waitFor(() => expect(content.ownerDocument.activeElement).toBe(content));
    const root = content.closest('wordgard-editor');
    const editor = root && Wordgard.findFromDOM(root);
    await expect(editor).toBeTruthy();
    if (!editor) {
      return;
    }
    const { selection } = editor.state;
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(content.ownerDocument.activeElement).toBe(scroller));
    await expect(scroller.matches(':focus-visible')).toBe(true);

    const html = toHtml(editor.state);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(content.ownerDocument.activeElement).toBe(content));
    await expect(editor.state.selection.eq(selection)).toBe(true);
    // The Enter that returned the focus splits no block.
    await expect(toHtml(editor.state)).toBe(html);
  },
};

/**
 * Test:
 * 1. A press below the text focuses the editor and puts the caret at the end of the document.
 */
export const ClickBelowTextTest: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('wg-content')).not.toBeNull());
    const content = canvasElement.querySelector<HTMLElement>('wg-content');
    const root = content?.closest('wordgard-editor');
    const editor = root && Wordgard.findFromDOM(root);
    if (!content || !editor) {
      return;
    }
    const scroller = canvasElement.querySelector<HTMLElement>('wg-scroller');
    const { left, bottom } = content.getBoundingClientRect();
    await expect(scroller && scroller.getBoundingClientRect().bottom > bottom + 40).toBe(true);
    await userEvent.pointer({
      keys: '[MouseLeft]',
      target: scroller ?? content,
      coords: { clientX: left + 20, clientY: bottom + 20 },
    });
    await waitFor(() => expect(content.ownerDocument.activeElement).toBe(content));
    await expect(editor.state.selection.head).toBe(editor.state.doc.length - 1);
  },
};

/**
 * Test:
 * 1. A table as large as the grid allows, wider and taller than the document, is drawn at its own size and scrolls in
 *    its own box: its columns are not squeezed, and the document does not grow sideways.
 */
export const LargeTableGridTest: Story = {
  args: {
    initialValue: [
      '<p>Before the table.</p><table><tr>',
      Array.from({ length: MAX_GRID_COLUMNS }, (_, column) => `<th>Column ${column}</th>`).join(''),
      '</tr>',
      Array.from(
        { length: MAX_GRID_ROWS },
        (_, row) =>
          `<tr>${Array.from({ length: MAX_GRID_COLUMNS }, (_, column) => `<td>R${row} C${column}</td>`).join('')}</tr>`,
      ).join(''),
      '</table><p>After the table.</p>',
    ].join(''),
    options: { tables: true },
    grid: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const content = within(await canvas.findByTestId('table-editor')).getByTestId('grid-editor.content');
    const cells = await within(content).findAllByTestId('table-editor.cell');
    await expect(cells).toHaveLength((MAX_GRID_ROWS + 1) * MAX_GRID_COLUMNS);
    // 1. The table scrolls in its own box; its cells are wide enough for their text.
    await expect(content.scrollWidth).toBeGreaterThan(content.clientWidth);
    await expect(content.scrollHeight).toBeGreaterThan(content.clientHeight);
    await expect(cells[0].getBoundingClientRect().width).toBeGreaterThan(48);
    const scroller = canvasElement.querySelector<HTMLElement>('wg-scroller');
    await expect(scroller && scroller.scrollWidth <= scroller.clientWidth).toBe(true);
  },
};

const limitTable = (columns: number, rows: number) =>
  [
    '<table><tr>',
    Array.from({ length: columns }, (_, column) => `<th>C${column}</th>`).join(''),
    '</tr>',
    Array.from(
      { length: rows },
      (_, row) => `<tr>${Array.from({ length: columns }, (_, column) => `<td>R${row}C${column}</td>`).join('')}</tr>`,
    ).join(''),
    '</table>',
  ].join('');

/**
 * Two tables, each at one of the grid's limits: as many rows as it allows, and as many columns.
 *
 * Test:
 * 1. A cell of the tall table takes an edit, which is written to the document.
 * 2. The tall table offers no row to insert, and Tab past its last cell leaves the table rather than adding a row.
 * 3. The wide table offers no column to insert.
 */
export const GridLimitTest: Story = {
  args: {
    initialValue: `<p>Tall.</p>${limitTable(2, MAX_GRID_ROWS)}<p>Wide.</p>${limitTable(MAX_GRID_COLUMNS, 1)}<p>End.</p>`,
    options: { tables: true },
    grid: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const output = canvas.getByTestId('document.html');
    const rows = () => output.textContent?.match(/<tr>/g)?.length;
    await waitFor(() => expect(canvas.getAllByTestId('table-editor')).toHaveLength(2));
    const [tall, wide] = canvas.getAllByTestId('table-editor');
    const tallCells = within(tall).getAllByTestId('table-editor.cell');
    const wideCells = within(wide).getAllByTestId('table-editor.cell');
    await expect(tallCells).toHaveLength((MAX_GRID_ROWS + 1) * 2);
    await expect(wideCells).toHaveLength(2 * MAX_GRID_COLUMNS);

    // 1.
    await userEvent.clear(tallCells[3]);
    await userEvent.type(tallCells[3], 'Edited{Enter}');
    await waitFor(() => expect(output.textContent).toContain('Edited'));
    const before = rows();

    // 2.
    await userEvent.click(tallCells[tallCells.length - 1]);
    await userEvent.click(within(tall).getByTestId('table-editor.row'));
    await expect(await body.findByTestId('table-editor.row.remove')).toBeInTheDocument();
    await expect(body.queryByTestId('table-editor.row.insert-after')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(tallCells[tallCells.length - 1]);
    await userEvent.keyboard('{Tab}');
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement?.getAttribute('data-table-cell')).toBeFalsy());
    await expect(rows()).toBe(before);

    // 3.
    await userEvent.click(wideCells[wideCells.length - 1]);
    await userEvent.click(within(wide).getByTestId('table-editor.column'));
    await expect(await body.findByTestId('table-editor.column.remove')).toBeInTheDocument();
    await expect(body.queryByTestId('table-editor.column.insert-after')).toBeNull();
    await userEvent.keyboard('{Escape}');
  },
};

/**
 * Test:
 * 1. A table larger than the grid allows is drawn as its own cells, not edited, in a box it scrolls in.
 * 2. With the caret beside the table, which starts the document, no list or format button shows as pressed; a mark
 *    stored on the caret does.
 */
export const LargeTableTest: Story = {
  args: {
    initialValue: [
      '<table><tr>',
      Array.from({ length: MAX_GRID_COLUMNS + 10 }, (_, column) => `<th>H${column}</th>`).join(''),
      '</tr>',
      Array.from(
        { length: MAX_GRID_ROWS + 20 },
        (_, row) =>
          `<tr>${Array.from({ length: MAX_GRID_COLUMNS + 10 }, (_, column) => `<td>R${row} C${column}</td>`).join('')}</tr>`,
      ).join(''),
      '</table>',
    ].join(''),
    options: { tables: true },
    grid: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByTestId('document.plain-table');
    await expect(canvas.queryByTestId('table-editor')).toBeNull();
    await expect(within(table).getByText(`H${MAX_GRID_COLUMNS + 9}`)).toBeInTheDocument();
    await expect(within(table).getByText(`R${MAX_GRID_ROWS + 19} C${MAX_GRID_COLUMNS + 9}`)).toBeInTheDocument();
    await expect(table.querySelector('input')).toBeNull();
    await expect(table.scrollHeight).toBeGreaterThan(table.clientHeight);
    await expect(table.scrollWidth).toBeGreaterThan(table.clientWidth);
    // 2. The caret starts beside the table, where no textblock is selected, so nothing is shown as applying to one.
    await expect(await canvas.findByTestId('document.toolbar.bullet')).toBeInTheDocument();
    await expect(pressedButtons(canvasElement)).toEqual([]);
    //    A mark stored on that caret is shown as applying, though.
    await userEvent.click(canvas.getByTestId('document.toolbar.strong'));
    await waitFor(() => expect(pressedButtons(canvasElement)).toEqual(['document.toolbar.strong']));
  },
};
