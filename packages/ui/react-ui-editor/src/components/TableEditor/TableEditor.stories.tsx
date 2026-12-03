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
 *    the one before, Enter to the cell below, Escape back to the text. Tab in the last cell adds a row and goes to
 *    its first cell. The arrow keys go to the cell beside, above
 *    or below, where the caret is put at the end of the text; left and right move the caret first while it has
 *    text to cross, and go on from the end of a row to the start of the next.
 * 2. The arrow keys carry the caret across the table as across lines of text: down from the line over it into its
 *    top row and out under its bottom row, right from the end of the line before it into its first cell and out
 *    past its last, and back the same ways.
 * 3. Shift with an arrow, a click with Shift, or a press dragged across cells selects a block of cells, with no
 *    text shown as selected in the cell it grew from, where the caret stays after the text. Delete empties the
 *    block, copy takes it as text, and the toolbar acts on every row and column of it.
 * 4. With a cell selected, the toolbar over the table adds, moves and removes a column or a row, and its three
 *    alignment buttons show how the column is aligned; pressing the one that is on clears it. The toolbar is shown
 *    only while the table has the pointer or the focus, over what is around the table: the table alone takes
 *    space in the document. Come to by the pointer with no cell selected, it selects the cell the pointer last
 *    stayed in, and acts on that.
 * 5. The pointer over a cell draws one handle over its column and one at the right of its row, and no other: the
 *    same round button for both. A press on a handle selects the column or the row and opens a menu that adds,
 *    moves or removes it, each item with an icon. A menu lists only what it will do: the first column has no "Move
 *    column left", the last row no "Move row down"; the header row's menu only adds a row below, and the row
 *    under it has no "Move row up".
 * 6. The header row has the background a drawn markdown table gives it; the table's lines are faint, and its left
 *    line is not cut off.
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
  /** Moves the pointer to the middle of an element, as a hand does: the handles go by where the pointer is. */
  const point = (user: ReturnType<typeof userEvent.setup>, target: HTMLElement) => {
    const { left, top, width, height } = target.getBoundingClientRect();
    return user.pointer({ target, coords: { clientX: left + width / 2, clientY: top + height / 2 } });
  };
  /** The columns or the rows of a table whose handle is drawn. */
  const drawn = (table: number, axis: 'cols' | 'rows') =>
    [...editors()[table].querySelectorAll<HTMLElement>(`[data-testid="grid-editor.track.${axis}"]`)].flatMap(
      (track, index) => (getComputedStyle(track).visibility === 'visible' ? [index] : []),
    );
  /** Whether a cell has the caret after its text with none of it selected. */
  const collapsed = (input: HTMLInputElement) =>
    input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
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
  return { source, body, editors, cell, tables, pick, align, handle, point, drawn, collapsed, ready, undo };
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
    // 6. Tab in the last cell writes what was typed, adds a row, and puts the focus in the new row's first cell;
    //    Shift-Tab in the first cell stays there.
    await user.click(cell(1, 'r1c1'));
    await user.type(cell(1, 'r1c1'), '0');
    await user.keyboard('{Tab}');
    await waitFor(() =>
      expect(tables()[1].rows).toEqual([
        ['a', '10'],
        ['', ''],
      ]),
    );
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement).toBe(cell(1, 'r2c0')));
    await user.keyboard('b{Tab}2{Tab}');
    await waitFor(() =>
      expect(tables()[1].rows).toEqual([
        ['a', '10'],
        ['b', '2'],
        ['', ''],
      ]),
    );
    await waitFor(() => expect(canvasElement.ownerDocument.activeElement).toBe(cell(1, 'r3c0')));
    await user.click(cell(1, 'r0c0'));
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    await expect(canvasElement.ownerDocument.activeElement).toBe(cell(1, 'r0c0'));
    await expect(tables()[1].rows).toHaveLength(3);
    //    The row and the text are each one step to take back.
    await undo();
    await waitFor(() => expect(tables()[1].rows).toHaveLength(2));
    // 7. The first table is byte for byte what it was.
    await expect(source().startsWith(TEXT.slice(0, TEXT.indexOf(KEYS)))).toBe(true);
  },
};

export const ArrowTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { source, cell, collapsed, ready } = harness(canvasElement);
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
    // 4. A key held with Shift leaves the focus in the cell, at the table's edge too, and selects none of its text.
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await expect(active()).toBe(cell(0, 'r0c0'));
    await expect(collapsed(cell(0, 'r0c0'))).toBe(true);
    await user.keyboard('{Shift>}{ArrowUp}{ArrowUp}{ArrowLeft}{/Shift}');
    await expect(active()).toBe(cell(0, 'r0c0'));
    await expect(collapsed(cell(0, 'r0c0'))).toBe(true);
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
    const { editors, cell, handle, point, drawn, ready } = harness(canvasElement);
    await ready();
    const [frame] = editors();
    const part = (testId: string) => required(frame.querySelector<HTMLElement>(`[data-testid="${testId}"]`));
    const bar = (visibility: 'visible' | 'hidden') =>
      waitFor(() => expect(getComputedStyle(part('table-editor.bar')).visibility).toBe(visibility));
    const handles = (cols: number[], rows: number[]) =>
      waitFor(async () => {
        await expect(drawn(0, 'cols')).toEqual(cols);
        await expect(drawn(0, 'rows')).toEqual(rows);
      });
    /** Where a cell of the first table is drawn. */
    const frameOf = (id: string) =>
      required(
        frame.querySelector<HTMLElement>(`[data-testid="grid-editor.cell"][data-cell="${id}"]`),
      ).getBoundingClientRect();
    // 1. At rest the table is all there is: no toolbar and no handle is drawn, and no space is kept for either
    //    beyond the one pixel its outer line is drawn in, which starts where the text does.
    await bar('hidden');
    await handles([], []);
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
    // 4. With the focus in a cell the toolbar lies over what is above the table, which does not move; the focus
    //    alone draws no handle.
    cell(0, 'r1c1').focus();
    await bar('visible');
    await handles([], []);
    await expect(part('grid-editor.toolbar').getBoundingClientRect().bottom).toBeLessThanOrEqual(table.top + 1);
    await expect(part('grid-editor.fitted').getBoundingClientRect().top).toBe(table.top);
    // 5. The pointer over a cell draws the handle over its column and the one at the right of its row, and no
    //    other; they follow the pointer from cell to cell.
    await point(user, cell(0, 'r1c1'));
    await handles([1], [1]);
    /** The round button drawn in a handle, which is itself as long as its column or its row. */
    const button = (part: HTMLElement) =>
      required(part.querySelector<HTMLElement>('[data-testid="grid-editor.handle"]'));
    const [over, beside] = [handle(0, 'cols', 1), handle(0, 'rows', 1)].map((part) =>
      button(part).getBoundingClientRect(),
    );
    await expect(over.bottom).toBeLessThanOrEqual(table.top + 1);
    await expect(beside.left).toBeGreaterThanOrEqual(table.right - 1);
    //    Both are the one round button, at the middle of the column and of the row.
    for (const { width, height } of [over, beside]) {
      await expect([width, height]).toEqual([over.width, over.width]);
    }
    await expect(parseFloat(getComputedStyle(button(handle(0, 'rows', 1))).borderRadius)).toBeGreaterThanOrEqual(
      over.width / 2,
    );
    const [column, row] = [frameOf('r0c1'), frameOf('r1c0')];
    await expect(Math.abs(over.left + over.width / 2 - (column.left + column.width / 2))).toBeLessThan(1);
    await expect(Math.abs(beside.top + beside.height / 2 - (row.top + row.height / 2))).toBeLessThan(1);
    //    A handle reaches the table along the whole of its column or its row, so the pointer on its way from a
    //    cell to the button is never off the table, which would take the button away.
    const [above, right] = [handle(0, 'cols', 1), handle(0, 'rows', 1)].map((part) => part.getBoundingClientRect());
    await expect(above.bottom).toBeGreaterThanOrEqual(table.top);
    await expect(above.width).toBeGreaterThanOrEqual(column.width - 1);
    await expect(right.left).toBeLessThanOrEqual(table.right);
    await expect(right.height).toBeGreaterThanOrEqual(row.height - 1);
    //    The toolbar is over them and covers neither.
    await expect(part('grid-editor.toolbar').getBoundingClientRect().bottom).toBeLessThanOrEqual(over.top);
    //    A press on either reaches it: the toolbar, which is shown too, does not lie over a handle.
    await bar('visible');
    for (const part of [handle(0, 'cols', 1), handle(0, 'rows', 1)]) {
      const { left, top, width, height } = part.getBoundingClientRect();
      const hit = canvasElement.ownerDocument.elementFromPoint(left + width / 2, top + height / 2);
      await expect(part.contains(hit)).toBe(true);
    }
    await point(user, cell(0, 'r2c2'));
    await handles([2], [2]);
    // 6. On a handle the pointer is over one track only; off the table no handle is left.
    await point(user, handle(0, 'rows', 2));
    await handles([], [2]);
    await point(user, text);
    await handles([], []);
    // 7. The toolbar goes as the focus leaves the table, and no cell is left selected.
    await user.keyboard('{Escape}');
    await bar('hidden');
    const selected = () =>
      [...frame.querySelectorAll('[data-testid="grid-editor.cell"][aria-selected="true"]')].map((cell) =>
        cell.getAttribute('data-cell'),
      );
    await waitFor(() => expect(selected()).toEqual([]));
    // 8. A pointer that comes to the toolbar with no cell selected selects the cell it last stayed in, and not one
    //    it only crossed on its way, so the toolbar has a cell to act on; the cell goes with the pointer.
    /** Moves the pointer from one element to another as a browser tells it, each event naming the other element. */
    const move = async (from: Element, to: Element) => {
      await fireEvent.pointerOut(from, { relatedTarget: to });
      await fireEvent.pointerOver(to, { relatedTarget: from });
    };
    await expect(within(frame).getByTestId('table-editor.row')).toBeDisabled();
    await move(text, cell(0, 'r1c1'));
    await new Promise((resolve) => setTimeout(resolve, 250));
    await move(cell(0, 'r1c1'), cell(0, 'r0c1'));
    await move(cell(0, 'r0c1'), part('table-editor.bar'));
    await waitFor(() => expect(selected()).toEqual(['r1c1']));
    await waitFor(() => expect(within(frame).getByTestId('table-editor.row')).toBeEnabled());
    await move(part('table-editor.bar'), text);
    await waitFor(() => expect(selected()).toEqual([]));
    // 9. Having stayed in none, it selects the last it crossed.
    await move(text, cell(0, 'r2c0'));
    await move(cell(0, 'r2c0'), part('table-editor.bar'));
    await waitFor(() => expect(selected()).toEqual(['r2c0']));
    // 10. The toolbar acts on that cell. With no hover to show it here its button cannot take the focus, as it does
    //     in a browser, so the cell still goes with the pointer.
    await user.click(within(frame).getByTestId('table-editor.align.center'));
    await waitFor(() => expect(cell(0, 'r2c0').dataset.align).toBe('center'));
    await expect(selected()).toEqual(['r2c0']);
    await move(part('table-editor.bar'), text);
    await waitFor(() => expect(selected()).toEqual([]));
    await expect(cell(0, 'r2c0').dataset.align).toBe('center');
    // 11. With the focus in the table the cell is kept when the pointer leaves the toolbar.
    await user.click(cell(0, 'r1c0'));
    await waitFor(() => expect(selected()).toEqual(['r1c0']));
    await move(cell(0, 'r1c0'), part('table-editor.bar'));
    await move(part('table-editor.bar'), text);
    await expect(selected()).toEqual(['r1c0']);
  },
};

export const SelectionTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { source, editors, cell, tables, pick, align, collapsed, ready, undo } = harness(canvasElement);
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
    // No text of that cell is selected with the block: the caret is after its text.
    await expect(collapsed(cell(0, 'r1c0'))).toBe(true);
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c0', 'r1c1']));
    // 2. A press with Shift grows the block to the cell pressed, and the focus stays where the block started.
    await user.keyboard('{Shift>}');
    await user.click(cell(0, 'r2c2'));
    await user.keyboard('{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c0', 'r1c1', 'r1c2', 'r2c0', 'r2c1', 'r2c2']));
    await expect(active()).toBe(cell(0, 'r1c0'));
    await expect(collapsed(cell(0, 'r1c0'))).toBe(true);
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
    // 7. Escape gives the block up and stays in the cell; typing does the same, and goes on from the caret.
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r0c2', 'r1c2']));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(selected()).toEqual(['r1c2']));
    await expect(active()).toBe(cell(0, 'r1c2'));
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    await waitFor(() => expect(selected()).toEqual(['r1c2', 'r2c2']));
    await user.keyboard('x');
    await waitFor(() => expect(selected()).toEqual(['r1c2']));
    await expect(cell(0, 'r1c2').value).toBe('ripex');
    await user.keyboard('{Escape}');
    // 8. A press dragged from one cell across others selects the block between them.
    await user.pointer([
      { keys: '[MouseLeft>]', target: cell(0, 'r0c0') },
      { target: cell(0, 'r1c1') },
      { keys: '[/MouseLeft]' },
    ]);
    await waitFor(() => expect(selected()).toEqual(['r0c0', 'r0c1', 'r1c0', 'r1c1']));
    await expect(active()).toBe(cell(0, 'r0c0'));
    await expect(cell(0, 'r0c0').selectionStart).toBe(cell(0, 'r0c0').selectionEnd);
    // 9. Selecting wrote nothing, and the other table has no part in it.
    await expect(source()).toBe(TEXT);
    await expect(editors()[1].querySelectorAll('[aria-selected="true"]')).toHaveLength(0);
  },
};

export const StructureTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const { source, body, cell, tables, pick, align, handle, point, ready, undo } = harness(canvasElement);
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
    //    A line parts them from the menus of columns and rows.
    const group = required(align(0, 'left').closest('[role="radiogroup"]'));
    await expect(group.previousElementSibling?.getAttribute('role')).toBe('separator');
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
    // 7. The handle at the right of the row under the pointer selects the row and opens its menu, which acts on
    //    that row; every item of the menu has an icon.
    const items = (axis: 'row' | 'column') =>
      [...canvasElement.ownerDocument.querySelectorAll<HTMLElement>(`[data-testid^="table-editor.${axis}."]`)].map(
        (item) => ({ id: item.dataset.testid?.split('.').at(-1), icons: item.querySelectorAll('svg').length }),
      );
    const all = ['insert-before', 'insert-after', 'move-before', 'move-after', 'remove'];
    const without = (...ids: string[]) => all.filter((id) => !ids.includes(id)).map((id) => ({ id, icons: 1 }));
    /** Opens the menu of a handle, says what it lists, and closes it. */
    const listed = async (axis: 'rows' | 'cols', index: number) => {
      const name = axis === 'rows' ? 'row' : 'column';
      await user.click(handle(0, axis, index));
      await body.findByTestId(`table-editor.${name}.insert-after`);
      const list = items(name);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(items(name)).toEqual([]));
      return list;
    };
    await point(user, cell(0, 'r1c0'));
    await user.click(handle(0, 'rows', 1));
    await waitFor(() => expect(handle(0, 'rows', 1).getAttribute('aria-pressed')).toBe('true'));
    await body.findByTestId('table-editor.row.insert-after');
    // The row under the header does not move up into the header's place.
    await expect(items('row')).toEqual(without('move-before'));
    await user.click(await body.findByTestId('table-editor.row.insert-after'));
    await waitFor(() =>
      expect(fruit().rows).toEqual([
        ['3', 'Apple', 'ripe'],
        ['', '', ''],
        ['12', 'Fig', ''],
      ]),
    );
    //    A menu lists only what it will do: a row between two others moves both ways, the last one only up.
    await expect(await listed('rows', 2)).toEqual(without());
    await expect(await listed('rows', 3)).toEqual(without('move-after'));
    await user.click(handle(0, 'rows', 2));
    await user.click(await body.findByTestId('table-editor.row.remove'));
    await waitFor(() => expect(fruit().rows).toHaveLength(2));
    // 8. A column's handle does the same for the column: the first does not move left, nor the last right.
    await expect(await listed('cols', 1)).toEqual(without());
    await expect(await listed('cols', 2)).toEqual(without('move-after'));
    await user.click(handle(0, 'cols', 0));
    await body.findByTestId('table-editor.column.remove');
    await expect(items('column')).toEqual(without('move-before'));
    await user.click(await body.findByTestId('table-editor.column.remove'));
    await waitFor(() => expect(fruit().header).toEqual(['Name', 'Note']));
    await undo();
    await waitFor(() => expect(fruit().header).toEqual(['Qty', 'Name', 'Note']));
    // 9. The header stays the header: its menu has no row to add above it and does not move it.
    await user.click(handle(0, 'rows', 0));
    await body.findByTestId('table-editor.row.insert-after');
    await expect(items('row').map(({ id }) => id)).toEqual(['insert-after']);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(items('row')).toEqual([]));
    //    The toolbar's menu of rows says the same while the selection takes in the header row.
    const toolbar = () => within(required(canvasElement.querySelector<HTMLElement>('[data-testid="table-editor"]')));
    await user.click(cell(0, 'r0c1'));
    await user.click(toolbar().getByTestId('table-editor.row'));
    await body.findByTestId('table-editor.row.insert-after');
    await expect(items('row')).toEqual([{ id: 'insert-after', icons: 1 }]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(items('row')).toEqual([]));
    //    Of every row under the header it can only remove them, and says so of several; of every column, nothing
    //    but add one.
    await user.click(cell(0, 'r1c0'));
    await user.keyboard('{Shift>}{ArrowDown}{ArrowRight}{ArrowRight}{/Shift}');
    await user.click(toolbar().getByTestId('table-editor.row'));
    await expect((await body.findByTestId('table-editor.row.remove')).textContent).toContain('Remove rows');
    await expect(items('row').map(({ id }) => id)).toEqual(['insert-before', 'insert-after', 'remove']);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(items('row')).toEqual([]));
    await user.click(cell(0, 'r1c0'));
    await user.keyboard('{Shift>}{ArrowRight}{ArrowRight}{/Shift}');
    await user.click(toolbar().getByTestId('table-editor.column'));
    await body.findByTestId('table-editor.column.insert-after');
    await expect(items('column').map(({ id }) => id)).toEqual(['insert-before', 'insert-after']);
    await user.keyboard('{Escape}');
    // 10. The other table and the text around both are byte for byte what they were.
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
