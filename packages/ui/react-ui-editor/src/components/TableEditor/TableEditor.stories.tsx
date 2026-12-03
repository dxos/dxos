//
// Copyright 2026 DXOS.org
//

import { EditorView } from '@codemirror/view';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import {
  type MarkdownTable,
  type TableAlign,
  type WidgetState,
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  parseTable,
  widgetHost,
} from '@dxos/ui-editor';

import { translations } from '#translations';

import { useTextEditor } from '../../hooks/index.ts';
import { tableEditor } from './index.ts';

type StoryProps = {
  /** The markdown the document starts with. */
  text: string;
  /** A document that cannot be edited, which keeps the drawn table. */
  readOnly?: boolean;
};

/** A markdown document whose tables are edited in place, beside its source as each edit leaves it. */
const DefaultStory = ({ text, readOnly }: StoryProps) => {
  const themeMode = Hooks.useThemeMode();
  const [widgets, setWidgets] = useState<WidgetState[]>([]);
  const [source, setSource] = useState(text);
  const extensions = useMemo(
    () => [
      createThemeExtensions({ themeMode }),
      createBasicExtensions({ lineWrapping: true, readOnly }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      widgetHost({ setWidgets }),
      tableEditor(),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          setSource(update.state.doc.toString());
        }
      }),
    ],
    [themeMode, readOnly],
  );
  const { parentRef, view } = useTextEditor({ initialValue: text, extensions }, [extensions]);

  return (
    <div className='flex flex-col size-full'>
      <Toolbar.Root>
        <Button.Root
          data-testid='table-editor.story.home'
          onClick={() => {
            view?.dispatch({ selection: { anchor: 0 } });
            view?.focus();
          }}
        >
          Caret to the start
        </Button.Root>
      </Toolbar.Root>
      <div className='grid grid-cols-2 dx-grow'>
        <div className='relative'>
          <div ref={parentRef} className='dx-cover p-4 overflow-auto' />
          {widgets.map(({ id, root, Component, props }) => (
            <div key={id}>{createPortal(<Component {...props} />, root)}</div>
          ))}
        </div>
        <pre data-testid='table-editor.story.source' className='overflow-auto p-4 font-mono text-xs'>
          {source}
        </pre>
      </div>
    </div>
  );
};

const FRUIT = ['| Name | Qty | Note |', '| :--- | --: | --- |', '| Apple | 3 | ripe |', '| Fig | 12 | |'].join('\n');

const KEYS = ['| Key | Value |', '| --- | --- |', '| a | 1 |'].join('\n');

const TEXT = ['# Tables', 'A table of fruit.', FRUIT, 'Text between the tables.', KEYS, 'The end.', ''].join('\n\n');

const meta = {
  title: 'ui/react-ui-editor/TableEditor',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A document with two tables, each drawn as its editor; the markdown on the right is the document as it stands.
 *
 * Test:
 * 1. Click a cell and type: the text is written when the cell is left. Tab and Shift-Tab go to the next cell and
 *    the one before, Enter to the cell below, Escape back to the text. The arrow keys go to the cell beside, above
 *    or below, where the caret is put at the end of the text; left and right move the caret first while it has
 *    text to cross, and go on from the end of a row to the start of the next.
 * 2. The arrow keys carry the caret across the table as across lines of text: down from the line over it into its
 *    top row and out under its bottom row, right from the end of the line before it into its first cell and out
 *    past its last, and back the same ways.
 * 3. Shift with an arrow, a click with Shift, or a press dragged across cells selects a block of cells. Delete
 *    empties the block, copy takes it as text, and the toolbar acts on every row and column of it.
 * 4. With a cell selected, the toolbar over the table adds, moves and removes a column or a row, and its three
 *    alignment buttons show how the column is aligned; pressing the one that is on clears it. The toolbar and the
 *    handles (columns over the table, rows at its right) are shown only while the table has the pointer or the
 *    focus, over what is around the table: the table alone takes space in the document.
 * 5. A press on a handle selects its column or its row and opens a menu that adds, moves or removes it; the header
 *    row's menu has no "Insert row above".
 * 6. The header row has the background a drawn markdown table gives it, and the table's left line is not cut off.
 * 7. Only the table being edited changes on the right, and its columns are written at equal width.
 * 8. Cmd-Z in the text takes back one edit at a time.
 * 9. "Edit as markdown" shows the table's source in the document; moving the caret out of it draws the table again.
 */
export const Default: Story = {
  args: { text: TEXT },
};

/** A document that cannot be edited: the tables are drawn, with nothing to edit them. */
export const ReadOnly: Story = {
  args: { text: TEXT, readOnly: true },
};

const ALIGNMENTS: readonly TableAlign[] = ['left', 'center', 'right'];

const required = <T,>(value: T | null | undefined): T => {
  if (value === undefined || value === null) {
    throw new Error('Not found');
  }
  return value;
};

/** What the tests read and press in the story. */
const harness = (canvasElement: HTMLElement) => {
  const body = within(canvasElement.ownerDocument.body);
  const source = () => canvasElement.querySelector('[data-testid="table-editor.story.source"]')?.textContent ?? '';
  const editors = () => [...canvasElement.querySelectorAll<HTMLElement>('[data-testid="table-editor"]')];
  const cell = (table: number, id: string) =>
    required(editors()[table]?.querySelector<HTMLInputElement>(`[data-table-cell="${id}"]`));
  /** The tables of the document's markdown, in order. */
  const tables = (): MarkdownTable[] =>
    source()
      .split(/\n{2,}/)
      .filter((block) => block.startsWith('|'))
      .map((block) => required(parseTable(block)));
  /** Picks an item of one of a table's toolbar menus. */
  const pick = async (user: ReturnType<typeof userEvent.setup>, table: number, menu: string, item: string) => {
    await user.click(within(editors()[table]).getByTestId(`table-editor.${menu}`));
    await user.click(await body.findByTestId(`table-editor.${menu}.${item}`));
  };
  /** One of the three alignment buttons of a table's toolbar. */
  const align = (table: number, value: TableAlign) =>
    within(editors()[table]).getByTestId(`table-editor.align.${value}`);
  /** One of the handles of a table: a column's over it, a row's at its right. */
  const handle = (table: number, axis: 'cols' | 'rows', index: number) =>
    required(editors()[table].querySelectorAll<HTMLElement>(`[data-testid="grid-editor.track.${axis}"]`)[index]);
  const ready = () => waitFor(() => expect(editors()).toHaveLength(2));
  /** Undoes one change of the document, as the key does in the text. */
  const undo = async () => {
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    await fireEvent.keyDown(required(canvasElement.querySelector('.cm-content')), {
      key: 'z',
      code: 'KeyZ',
      keyCode: 90,
      metaKey: mac,
      ctrlKey: !mac,
    });
  };
  return { source, body, editors, cell, tables, pick, align, handle, ready, undo };
};

export const CellTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { source, cell, tables, ready, undo } = harness(canvasElement);
    await ready();
    await expect(source()).toBe(TEXT);
    // 1. What is typed in a cell is written when the cell is left, as that cell alone, at equal column widths.
    await user.click(cell(0, 'r1c2'));
    await user.clear(cell(0, 'r1c2'));
    await user.type(cell(0, 'r1c2'), 'sweet');
    await expect(source()).toBe(TEXT);
    await user.keyboard('{Tab}');
    const edited = [
      '| Name  | Qty | Note  |',
      '| :---- | --: | ----- |',
      '| Apple |   3 | sweet |',
      '| Fig   |  12 |       |',
    ].join('\n');
    await waitFor(() => expect(source()).toBe(TEXT.replace(FRUIT, edited)));
    // 2. Tab went to the next cell, Shift-Tab goes back, Enter goes down, and the table kept the focus throughout.
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement).toBe(cell(0, 'r2c0')));
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    await expect(canvasElement.ownerDocument.activeElement).toBe(cell(0, 'r1c2'));
    await expect(cell(0, 'r1c2').value).toBe('sweet');
    await user.keyboard('{Enter}');
    await expect(canvasElement.ownerDocument.activeElement).toBe(cell(0, 'r2c2'));
    // 3. The other table and the text around both are byte for byte what they were.
    await expect(source()).toContain(`\n\nText between the tables.\n\n${KEYS}\n\nThe end.\n`);
    // 4. One undo takes the whole edit back.
    await undo();
    await waitFor(() => expect(source()).toBe(TEXT));
    await waitFor(() => expect(cell(0, 'r1c2').value).toBe('ripe'));
    // 5. Escape drops what was typed and leaves the table for the text.
    await user.click(cell(1, 'r1c0'));
    await user.type(cell(1, 'r1c0'), 'zzz');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement?.classList.contains('cm-content')).toBe(true));
    await expect(source()).toBe(TEXT);
    await expect(tables()[1].rows).toEqual([['a', '1']]);
  },
};

export const ArrowTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { source, cell, ready } = harness(canvasElement);
    await ready();
    const active = () => canvasElement.ownerDocument.activeElement;
    // 1. Down and up go to the cell below and the one above.
    await user.click(cell(0, 'r1c1'));
    await user.keyboard('{ArrowDown}');
    await expect(active()).toBe(cell(0, 'r2c1'));
    await user.keyboard('{ArrowUp}{ArrowUp}');
    await expect(active()).toBe(cell(0, 'r0c1'));
    // 2. A cell a key arrived at has the caret at the end of its text and nothing selected, so right goes straight
    //    on, and from the end of a row to the start of the next; left has the text to cross first.
    await expect(cell(0, 'r0c1').selectionStart).toBe('Qty'.length);
    await expect(cell(0, 'r0c1').selectionEnd).toBe('Qty'.length);
    await user.keyboard('{ArrowRight}');
    await expect(active()).toBe(cell(0, 'r0c2'));
    await user.keyboard('{ArrowRight}');
    await expect(active()).toBe(cell(0, 'r1c0'));
    await expect(cell(0, 'r1c0').selectionStart).toBe('Apple'.length);
    await user.keyboard('{ArrowLeft}');
    await expect(active()).toBe(cell(0, 'r1c0'));
    cell(0, 'r1c0').setSelectionRange(0, 0);
    await user.keyboard('{ArrowLeft}');
    await expect(active()).toBe(cell(0, 'r0c2'));
    cell(0, 'r0c2').setSelectionRange(0, 0);
    await user.keyboard('{ArrowLeft}');
    cell(0, 'r0c1').setSelectionRange(0, 0);
    await user.keyboard('{ArrowLeft}');
    await expect(active()).toBe(cell(0, 'r0c0'));
    // 3. With the caret inside the text the key is the text's; at the text's end it goes to the next cell.
    cell(0, 'r0c0').setSelectionRange(1, 1);
    await user.keyboard('{ArrowRight}');
    await expect(active()).toBe(cell(0, 'r0c0'));
    cell(0, 'r0c0').setSelectionRange(4, 4);
    await user.keyboard('{ArrowRight}');
    await expect(active()).toBe(cell(0, 'r0c1'));
    cell(0, 'r0c1').setSelectionRange(2, 2);
    await user.keyboard('{ArrowLeft}');
    await expect(active()).toBe(cell(0, 'r0c1'));
    cell(0, 'r0c1').setSelectionRange(0, 0);
    await user.keyboard('{ArrowLeft}');
    await expect(active()).toBe(cell(0, 'r0c0'));
    // 4. A key held with Shift leaves the focus in the cell, at the table's edge too.
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await expect(active()).toBe(cell(0, 'r0c0'));
    await user.keyboard('{Shift>}{ArrowUp}{ArrowUp}{ArrowLeft}{/Shift}');
    await expect(active()).toBe(cell(0, 'r0c0'));
    // 5. Moving about wrote nothing; what was typed is written as the arrow leaves the cell.
    await expect(source()).toBe(TEXT);
    await user.click(cell(0, 'r1c2'));
    await user.clear(cell(0, 'r1c2'));
    await user.type(cell(0, 'r1c2'), 'sweet');
    await user.keyboard('{ArrowDown}');
    const edited = [
      '| Name  | Qty | Note  |',
      '| :---- | --: | ----- |',
      '| Apple |   3 | sweet |',
      '| Fig   |  12 |       |',
    ].join('\n');
    await waitFor(() => expect(source()).toBe(TEXT.replace(FRUIT, edited)));
    await waitFor(() => expect(active()).toBe(cell(0, 'r2c2')));
  },
};

export const CrossTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const { source, cell, tables, ready } = harness(canvasElement);
    await ready();
    const active = () => canvasElement.ownerDocument.activeElement;
    const inText = () => active()?.classList.contains('cm-content') === true;
    /** The line of text the caret is in; none while the focus is in a table. */
    const line = () => {
      const anchor = canvasElement.ownerDocument.getSelection()?.anchorNode;
      const element = anchor instanceof Element ? anchor : anchor?.parentElement;
      return inText() ? element?.closest('.cm-line')?.textContent : undefined;
    };
    /** Puts the caret in the empty line over the first table. */
    const over = async () => {
      await user.click(canvas.getByTestId('table-editor.story.home'));
      await user.keyboard('{ArrowDown}{ArrowDown}');
      await waitFor(() => expect(line()).toBe('A table of fruit.'));
      await user.keyboard('{ArrowDown}');
      await waitFor(() => expect(line()).toBe(''));
    };
    // 1. Down from the text goes into the top row, on down the rows, and out to the line under the table.
    await over();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(active()).toBe(cell(0, 'r0c0')));
    await user.keyboard('{ArrowDown}{ArrowDown}');
    await expect(active()).toBe(cell(0, 'r2c0'));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(line()).toBe(''));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(line()).toBe('Text between the tables.'));
    // 2. Up from under the table goes into its bottom row, and out of its top row to the line over it.
    await user.keyboard('{ArrowUp}{ArrowUp}');
    await waitFor(() => expect(active()).toBe(cell(0, 'r2c0')));
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    await waitFor(() => expect(line()).toBe(''));
    await user.keyboard('{ArrowUp}');
    await waitFor(() => expect(line()).toBe('A table of fruit.'));
    // 3. Right from the end of the line before the table goes through every cell as text is read, and out after it.
    await over();
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(active()).toBe(cell(0, 'r0c0')));
    await user.keyboard('{ArrowRight}'.repeat(8));
    await expect(active()).toBe(cell(0, 'r2c2'));
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(line()).toBe(''));
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(line()).toBe('Text between the tables.'));
    // 4. Left comes back the same way, once the caret has crossed the text of each cell it arrives at the end of.
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    await waitFor(() => expect(active()).toBe(cell(0, 'r2c2')));
    /** Left with the caret at the start of the text of the cell that has the focus. */
    const left = async () => {
      const input = active();
      if (input instanceof HTMLInputElement) {
        input.setSelectionRange(0, 0);
      }
      await user.keyboard('{ArrowLeft}');
    };
    for (const id of ['r2c1', 'r2c0', 'r1c2', 'r1c1', 'r1c0', 'r0c2', 'r0c1', 'r0c0']) {
      await left();
      await expect(active()).toBe(cell(0, id));
      await expect(cell(0, id).selectionStart).toBe(cell(0, id).value.length);
    }
    await left();
    await waitFor(() => expect(line()).toBe(''));
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(line()).toBe('A table of fruit.'));
    // 5. Crossing wrote nothing; what was typed is written as the arrow leaves the table.
    await expect(source()).toBe(TEXT);
    await user.click(cell(1, 'r1c1'));
    await user.clear(cell(1, 'r1c1'));
    await user.type(cell(1, 'r1c1'), '2');
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(tables()[1].rows).toEqual([['a', '2']]));
    await waitFor(() => expect(inText()).toBe(true));
  },
};

export const OverlayTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { editors, cell, ready } = harness(canvasElement);
    await ready();
    const [frame] = editors();
    const part = (testId: string) => required(frame.querySelector<HTMLElement>(`[data-testid="${testId}"]`));
    const overlays = () => ['table-editor.bar', 'grid-editor.ruler.cols', 'grid-editor.ruler.rows'].map(part);
    const shown = (visibility: 'visible' | 'hidden') =>
      waitFor(async () => {
        for (const overlay of overlays()) {
          await expect(getComputedStyle(overlay).visibility).toBe(visibility);
        }
      });
    // 1. At rest the table is all there is: nothing is shown, and no space is kept for the toolbar or the rulers
    //    beyond the one pixel its outer line is drawn in, which starts where the text does.
    await shown('hidden');
    const [table, box] = [part('grid-editor.fitted').getBoundingClientRect(), frame.getBoundingClientRect()];
    await expect(box.height - table.height).toBeLessThanOrEqual(1);
    await expect(table.left - box.left).toBeCloseTo(1, 0);
    const text = required(canvasElement.querySelector<HTMLElement>('.cm-line') ?? undefined);
    await expect(Math.abs(text.getBoundingClientRect().left - box.left)).toBeLessThan(1);
    // 2. The line down the table's left is inside what the editor draws, so it is not cut off.
    const scroller = required(canvasElement.querySelector<HTMLElement>('.cm-scroller') ?? undefined);
    const first = part('grid-editor.cell').getBoundingClientRect();
    await expect(first.left).toBeGreaterThanOrEqual(scroller.getBoundingClientRect().left);
    // 3. The header row has the background of a drawn table's, and the rows under it have none.
    const ground = (id: string) => getComputedStyle(required(cell(0, id).parentElement)).backgroundColor;
    await expect(ground('r0c0')).not.toBe(ground('r1c0'));
    await expect(ground('r0c2')).toBe(ground('r0c0'));
    // 4. With the focus in a cell the toolbar and the column handles lie over the table and the row handles at its
    //    right, over what is around the table, which does not move.
    await user.click(cell(0, 'r1c1'));
    await shown('visible');
    const [bar, cols, rows] = overlays().map((overlay) => overlay.getBoundingClientRect());
    await expect(cols.bottom).toBeLessThanOrEqual(table.top + 1);
    await expect(rows.left).toBeGreaterThanOrEqual(table.right - 1);
    await expect(bar.bottom).toBeLessThanOrEqual(table.top + 1);
    await expect(part('grid-editor.fitted').getBoundingClientRect().top).toBe(table.top);
    // 5. They go as the focus leaves the table.
    await user.keyboard('{Escape}');
    await shown('hidden');
  },
};

export const SelectionTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { source, editors, cell, tables, pick, align, ready, undo } = harness(canvasElement);
    await ready();
    const active = () => canvasElement.ownerDocument.activeElement;
    const fruit = () => tables()[0];
    /** The cells of the first table that are drawn as selected. */
    const selected = () =>
      [...editors()[0].querySelectorAll('[data-testid="grid-editor.cell"][aria-selected="true"]')]
        .map((frame) => frame.getAttribute('data-cell'))
        .toSorted();
    // 1. Shift with an arrow grows a block from the cell with the focus, and takes it back in again.
    await user.click(cell(0, 'r1c0'));
    await user.keyboard('{Shift>}{ArrowDown}{ArrowRight}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c0', 'r1c1', 'r2c0', 'r2c1']));
    await expect(active()).toBe(cell(0, 'r1c0'));
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c0', 'r1c1']));
    // 2. A press with Shift grows the block to the cell pressed, and the focus stays where the block started.
    await user.keyboard('{Shift>}');
    await user.click(cell(0, 'r2c2'));
    await user.keyboard('{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c0', 'r1c1', 'r1c2', 'r2c0', 'r2c1', 'r2c2']));
    await expect(active()).toBe(cell(0, 'r1c0'));
    // 3. Copy takes the block as text, a tab between cells and a line for each row.
    const clipboardData = new DataTransfer();
    cell(0, 'r1c0').dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
    await expect(clipboardData.getData('text/plain')).toBe('Apple\t3\tripe\nFig\t12\t');
    // 4. Delete empties the block as one change, and the block stays selected.
    await user.keyboard('{Shift>}{ArrowLeft}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c0', 'r1c1', 'r2c0', 'r2c1']));
    await user.keyboard('{Delete}');
    await waitFor(() =>
      expect(fruit().rows).toEqual([
        ['', '', 'ripe'],
        ['', '', ''],
      ]),
    );
    await expect(selected()).toEqual(['r1c0', 'r1c1', 'r2c0', 'r2c1']);
    await undo();
    await waitFor(() => expect(source()).toBe(TEXT));
    // 5. The toolbar acts on every column and every row of the block, each as one change.
    await user.click(align(0, 'center'));
    await waitFor(() => expect(fruit().align).toEqual(['center', 'center', undefined]));
    await pick(user, 0, 'column', 'move-after');
    await waitFor(() => expect(fruit().header).toEqual(['Note', 'Name', 'Qty']));
    await waitFor(() => expect(selected()).toEqual(['r1c1', 'r1c2', 'r2c1', 'r2c2']));
    await pick(user, 0, 'row', 'remove');
    await waitFor(() => expect(fruit().rows).toEqual([]));
    await waitFor(() => expect(selected()).toEqual(['r0c1', 'r0c2']));
    await undo();
    await waitFor(() => expect(fruit().rows).toHaveLength(2));
    await undo();
    await undo();
    await waitFor(() => expect(source()).toBe(TEXT));
    // 6. With the caret inside the text, Shift with left or right selects text, and the cell stays the only one.
    await user.click(cell(0, 'r1c2'));
    cell(0, 'r1c2').setSelectionRange(2, 2);
    await user.keyboard('{Shift>}{ArrowLeft}{/Shift}');
    await expect(selected()).toEqual(['r1c2']);
    // 7. Escape gives the block up and stays in the cell; typing does the same.
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r0c2', 'r1c2']));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(selected()).toEqual(['r1c2']));
    await expect(active()).toBe(cell(0, 'r1c2'));
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c2', 'r2c2']));
    await user.keyboard('x');
    await waitFor(() => expect(selected()).toEqual(['r1c2']));
    await expect(cell(0, 'r1c2').value).toBe('x');
    await user.keyboard('{Escape}');
    // 8. A press dragged from one cell across others selects the block between them.
    await user.pointer([
      { keys: '[MouseLeft>]', target: cell(0, 'r0c0') },
      { target: cell(0, 'r1c1') },
      { keys: '[/MouseLeft]' },
    ]);
    await waitFor(() => expect(selected()).toEqual(['r0c0', 'r0c1', 'r1c0', 'r1c1']));
    await expect(active()).toBe(cell(0, 'r0c0'));
    // 9. Selecting wrote nothing, and the other table has no part in it.
    await expect(source()).toBe(TEXT);
    await expect(editors()[1].querySelectorAll('[aria-selected="true"]')).toHaveLength(0);
  },
};

export const StructureTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { source, body, cell, tables, pick, align, handle, ready, undo } = harness(canvasElement);
    await ready();
    const fruit = () => tables()[0];
    // 1. A column is added after the selected cell's, and removed again.
    await user.click(cell(0, 'r1c1'));
    await pick(user, 0, 'column', 'insert-after');
    await waitFor(() => expect(fruit().header).toEqual(['Name', 'Qty', '', 'Note']));
    await expect(fruit().align).toEqual(['left', 'right', undefined, undefined]);
    await expect(fruit().rows[0]).toEqual(['Apple', '3', '', 'ripe']);
    await pick(user, 0, 'column', 'remove');
    await waitFor(() => expect(fruit().header).toEqual(['Name', 'Qty', 'Note']));
    // 2. A row is added under the selected cell's, and removed again.
    await user.click(cell(0, 'r1c0'));
    await pick(user, 0, 'row', 'insert-after');
    await waitFor(() =>
      expect(fruit().rows).toEqual([
        ['Apple', '3', 'ripe'],
        ['', '', ''],
        ['Fig', '12', ''],
      ]),
    );
    await pick(user, 0, 'row', 'remove');
    await waitFor(() =>
      expect(fruit().rows).toEqual([
        ['Apple', '3', 'ripe'],
        ['Fig', '12', ''],
      ]),
    );
    // 3. A column moves with its alignment, and a row moves under the one below it.
    await user.click(cell(0, 'r1c0'));
    await pick(user, 0, 'column', 'move-after');
    await waitFor(() => expect(fruit().header).toEqual(['Qty', 'Name', 'Note']));
    await expect(fruit().align).toEqual(['right', 'left', undefined]);
    await pick(user, 0, 'row', 'move-after');
    await waitFor(() =>
      expect(fruit().rows).toEqual([
        ['12', 'Fig', ''],
        ['3', 'Apple', 'ripe'],
      ]),
    );
    // 4. One undo takes back the one move.
    await undo();
    await waitFor(() => expect(fruit().rows[0]).toEqual(['3', 'Apple', 'ripe']));
    await expect(fruit().header).toEqual(['Qty', 'Name', 'Note']);
    // 5. The three alignment buttons show how the selected cell's column is aligned; one changes the delimiter row
    //    and how the column is drawn.
    const on = () => ALIGNMENTS.filter((value) => align(0, value).getAttribute('data-state') === 'on');
    await user.click(cell(0, 'r1c0'));
    await waitFor(() => expect(on()).toEqual(['right']));
    await user.click(cell(0, 'r1c2'));
    await waitFor(() => expect(on()).toEqual([]));
    await expect(getComputedStyle(cell(0, 'r1c2')).textAlign).not.toBe('center');
    await user.click(align(0, 'center'));
    await waitFor(() => expect(fruit().align).toEqual(['right', 'left', 'center']));
    await waitFor(() => expect(on()).toEqual(['center']));
    await expect(
      source()
        .split('\n')
        .find((line) => line.startsWith('| -')),
    ).toMatch(/\| :-+: \|$/);
    await waitFor(() => expect(getComputedStyle(cell(0, 'r1c2')).textAlign).toBe('center'));
    await expect(cell(0, 'r1c2').dataset.align).toBe('center');
    // 6. The button that is on clears the alignment; another takes its place.
    await user.click(align(0, 'center'));
    await waitFor(() => expect(fruit().align).toEqual(['right', 'left', undefined]));
    await waitFor(() => expect(on()).toEqual([]));
    await user.click(align(0, 'right'));
    await waitFor(() => expect(fruit().align).toEqual(['right', 'left', 'right']));
    await user.click(align(0, 'left'));
    await waitFor(() => expect(fruit().align).toEqual(['right', 'left', 'left']));
    await waitFor(() => expect(on()).toEqual(['left']));
    // 7. A press on a row's handle selects the row and opens its menu, which acts on that row.
    await user.click(handle(0, 'rows', 1));
    await waitFor(() => expect(handle(0, 'rows', 1).getAttribute('aria-pressed')).toBe('true'));
    await user.click(await body.findByTestId('table-editor.row.insert-after'));
    await waitFor(() =>
      expect(fruit().rows).toEqual([
        ['3', 'Apple', 'ripe'],
        ['', '', ''],
        ['12', 'Fig', ''],
      ]),
    );
    await user.click(handle(0, 'rows', 2));
    await user.click(await body.findByTestId('table-editor.row.remove'));
    await waitFor(() => expect(fruit().rows).toHaveLength(2));
    // 8. A column's handle does the same for the column; the header row's menu cannot move it up, and has no row
    //    to add above it.
    await user.click(handle(0, 'cols', 0));
    await user.click(await body.findByTestId('table-editor.column.remove'));
    await waitFor(() => expect(fruit().header).toEqual(['Name', 'Note']));
    await undo();
    await waitFor(() => expect(fruit().header).toEqual(['Qty', 'Name', 'Note']));
    await user.click(handle(0, 'rows', 0));
    const up = await body.findByTestId('table-editor.row.move-before');
    await expect(up.hasAttribute('data-disabled') || up.getAttribute('aria-disabled') === 'true').toBe(true);
    await expect(body.queryByTestId('table-editor.row.insert-before')).toBeNull();
    await expect(body.queryByTestId('table-editor.row.insert-after')).not.toBeNull();
    await user.keyboard('{Escape}');
    // 9. The other table and the text around both are byte for byte what they were.
    await expect(source()).toContain(`\n\nText between the tables.\n\n${KEYS}\n\nThe end.\n`);
    await expect(source().startsWith('# Tables\n\nA table of fruit.\n\n| ')).toBe(true);
  },
};

export const SourceTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const { source, editors, cell, ready } = harness(canvasElement);
    await ready();
    const lines = () => [...canvasElement.querySelectorAll('.cm-line')].map((line) => line.textContent);
    await expect(lines()).not.toContain('| Key | Value |');
    // 1. The table's markdown takes the editor's place, with the caret in it, and the other table stays as drawn.
    await user.click(cell(1, 'r1c0'));
    await user.click(within(editors()[1]).getByTestId('table-editor.source'));
    await waitFor(() => expect(editors()).toHaveLength(1));
    await waitFor(() => expect(lines()).toContain('| Key | Value |'));
    await expect(canvasElement.ownerDocument.activeElement?.classList.contains('cm-content')).toBe(true);
    await expect(source()).toBe(TEXT);
    // 2. Moving the caret out of the markdown draws the table again.
    await user.click(canvas.getByTestId('table-editor.story.home'));
    await waitFor(() => expect(editors()).toHaveLength(2));
    await expect(cell(1, 'r1c0').value).toBe('a');
    await expect(source()).toBe(TEXT);
  },
};

export const ReadOnlyTest: Story = {
  args: ReadOnly.args,
  play: async ({ canvasElement }) => {
    // The tables are drawn, and nothing that edits one is there.
    await waitFor(() => expect(canvasElement.querySelectorAll('.cm-content table')).toHaveLength(2));
    await expect(canvasElement.querySelectorAll('[data-testid="table-editor"]')).toHaveLength(0);
    await expect(canvasElement.querySelectorAll('[data-testid="table-editor.cell"]')).toHaveLength(0);
    await expect(canvasElement.querySelectorAll('[data-testid="grid-editor.toolbar"]')).toHaveLength(0);
    await expect(canvasElement.querySelector('.cm-content table')?.textContent).toContain('Apple');
  },
};
