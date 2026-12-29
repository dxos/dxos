//
// Copyright 2026 DXOS.org
//

import { deleteCharBackward, deleteCharForward, deleteGroupBackward } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { forceParsing, syntaxTree } from '@codemirror/language';
import { Compartment, EditorState, StateEffect } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import * as Schema from 'effect/Schema';
import { describe, onTestFinished, test, vi } from 'vitest';

import { type WidgetState, widgetHost, widgetRebuildEffect } from '../../widgets/index.ts';
import { insertTable } from './formatting.ts';
import { type TableCrossing, editTable, getTableRange, isTableCreated, tableEditorWidgets } from './table-editor.ts';
import {
  MarkdownTable,
  type TableEdit,
  followTableCell,
  insertTableRow,
  parseTable,
  setTableCell,
} from './table-model.ts';
import { table, tableSourceEffect, tableSourceRanges } from './table.ts';

const FRUIT = ['| Name  | Qty | Note |', '| ----- | --- | ---- |', '| Apple | 3   | ripe |', '| Fig   | 12  |      |'];

const KEYS = ['| Key | Value |', '| --- | ----- |', '| a   | 1     |'];

const TEXT = ['Fruit.', '', ...FRUIT, '', 'Keys.', '', ...KEYS, '', 'The end.'].join('\n');

const isTable = Schema.is(MarkdownTable);

/** What a table's editor was given when it was drawn, which is what it still holds when it writes later. */
type Drawn = { tableId: number; table: MarkdownTable };

/** A document whose tables are drawn as editors, with what each editor was given. */
const createEditor = (doc: string, onEnter?: (crossing: TableCrossing) => void) => {
  let widgets: WidgetState[] = [];
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        markdown({ base: markdownLanguage }),
        table(),
        widgetHost({ setWidgets: (next) => (widgets = next) }),
        tableEditorWidgets(() => null, onEnter && { onEnter: (_, crossing) => (onEnter(crossing), true) }),
      ],
    }),
    parent: document.body.appendChild(document.createElement('div')),
  });
  onTestFinished(() => view.destroy());
  // The first parse stops at a time budget, which a loaded machine can spend before the last table; the rebuild that
  // parsing schedules comes in a microtask, after these synchronous tests read what was drawn.
  forceParsing(view, view.state.doc.length, 5_000);
  view.dispatch({ effects: widgetRebuildEffect.of(null) });
  /** The editors drawn, in the order of their tables in the document. */
  const drawn = (): Drawn[] =>
    widgets
      .flatMap(({ props: { tableId, table, range } }) =>
        typeof tableId === 'number' && isTable(table) ? [{ tableId, table, from: range.from }] : [],
      )
      .toSorted((first, second) => first.from - second.from)
      .map(({ tableId, table }) => ({ tableId, table }));
  const text = () => view.state.doc.toString();
  /** A change a peer makes: it reaches the document with no part in what any editor has drawn. */
  const peer = (find: string, insert: string) => {
    const from = text().indexOf(find);
    view.dispatch({ changes: { from, to: from + find.length, insert } });
  };
  /** Text a peer puts in right before `find`, as the one insertion a peer's own typing or paste arrives as. */
  const peerInsert = (find: string, insert: string) => {
    view.dispatch({ changes: { from: text().indexOf(find), insert } });
  };
  /** Puts the caret at `at`, or selects from it to `to`. */
  const caret = (at: number, to = at) => view.dispatch({ selection: { anchor: at, head: to } });
  /** A key pressed in the text; whether a binding took it. */
  const press = (key: string) => runScopeHandlers(view, new KeyboardEvent('keydown', { key }), 'editor');
  return { view, drawn, text, peer, peerInsert, caret, press };
};

/** The edit a cell makes of what was typed in it: into the cell it was typed in, followed from the table then drawn. */
const draft =
  ({ table }: Drawn, row: number, col: number, typed: string): TableEdit =>
  (current) => {
    const at = followTableCell(table, current, row, col);
    return at === undefined ? current : setTableCell(current, at.row, at.col, typed);
  };

describe('table editor', () => {
  test('names each table, and draws an editor for each', ({ expect }) => {
    const { view, drawn } = createEditor(TEXT);
    expect(drawn().map(({ table }) => table.header)).toEqual([
      ['Name', 'Qty', 'Note'],
      ['Key', 'Value'],
    ]);
    const [fruit, keys] = drawn();
    expect(fruit.tableId).not.toBe(keys.tableId);
    expect(getTableRange(view.state, fruit.tableId)).toMatchObject({ from: TEXT.indexOf(FRUIT[0]) });
    expect(getTableRange(view.state, keys.tableId)).toMatchObject({ from: TEXT.indexOf(KEYS[0]) });
  });

  test('an edit is made of the table as the document holds it, so what a peer changed in it is kept', ({ expect }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit] = drawn();
    // The peer's change is in the document, and the editor still holds the table it drew.
    peer('| 3   |', '| 400 |');
    expect(fruit.table.rows[0]).toEqual(['Apple', '3', 'ripe']);
    expect(editTable(view, fruit.tableId, draft(fruit, 2, 2, 'late'))).toBe(true);
    expect(text()).toBe(
      TEXT.replace(
        FRUIT.join('\n'),
        ['| Name  | Qty | Note |', '| ----- | --- | ---- |', '| Apple | 400 | ripe |', '| Fig   | 12  | late |'].join(
          '\n',
        ),
      ),
    );
  });

  test('two edits in one tick build on each other', ({ expect }) => {
    const { view, drawn, text } = createEditor(TEXT);
    const [, keys] = drawn();
    expect(editTable(view, keys.tableId, (current) => setTableCell(current, 1, 1, '10'))).toBe(true);
    expect(editTable(view, keys.tableId, (current) => insertTableRow(current, 2))).toBe(true);
    expect(text()).toBe(
      TEXT.replace(
        KEYS.join('\n'),
        ['| Key | Value |', '| --- | ----- |', '| a   | 10    |', '|     |       |'].join('\n'),
      ),
    );
    // The table keeps its name through its own edits.
    expect(drawn()[1].tableId).toBe(keys.tableId);
  });

  test('an edit that leaves the table as it is writes nothing', ({ expect }) => {
    const { view, drawn, text } = createEditor(TEXT);
    const [fruit] = drawn();
    expect(editTable(view, fruit.tableId, (current) => setTableCell(current, 1, 0, 'Apple'))).toBe(false);
    expect(editTable(view, fruit.tableId, (current) => current)).toBe(false);
    expect(text()).toBe(TEXT);
  });

  test('an edit goes to the table it was made for when a peer puts a table over it', ({ expect }) => {
    const { view, drawn, text, peerInsert } = createEditor(TEXT);
    const [fruit, keys] = drawn();
    const added = ['| New | Table |', '| --- | ----- |', '| Fig | 12    |'].join('\n');
    // Right where the table starts, and so in the place among the tables that the table had.
    peerInsert(FRUIT[0], `${added}\n\n`);
    expect(drawn().map(({ table }) => table.header)).toEqual([
      ['New', 'Table'],
      ['Name', 'Qty', 'Note'],
      ['Key', 'Value'],
    ]);
    // Each table drawn before keeps its name, and the new table has one of its own.
    const [first, second, third] = drawn();
    expect([second.tableId, third.tableId]).toEqual([fruit.tableId, keys.tableId]);
    expect([fruit.tableId, keys.tableId]).not.toContain(first.tableId);
    expect(editTable(view, fruit.tableId, draft(fruit, 2, 2, 'late'))).toBe(true);
    expect(editTable(view, keys.tableId, draft(keys, 1, 1, '2'))).toBe(true);
    expect(text()).toBe(
      [
        'Fruit.',
        '',
        added,
        '',
        ...FRUIT.slice(0, 3),
        '| Fig   | 12  | late |',
        '',
        'Keys.',
        '',
        ...KEYS.slice(0, 2),
        '| a   | 2     |',
        '',
        'The end.',
      ].join('\n'),
    );
  });

  test('an edit of a table a peer took away writes nothing, and not to the table now in its place', ({ expect }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit, keys] = drawn();
    peer(`${FRUIT.join('\n')}\n\nKeys.\n\n`, '');
    const left = ['Fruit.', '', ...KEYS, '', 'The end.'].join('\n');
    expect(text()).toBe(left);
    // The table that was second is where the first was, and is still the table it was.
    expect(getTableRange(view.state, keys.tableId)).toMatchObject({ from: left.indexOf(KEYS[0]) });
    expect(getTableRange(view.state, fruit.tableId)).toBeUndefined();
    expect(drawn().map(({ tableId }) => tableId)).toEqual([keys.tableId]);
    expect(editTable(view, fruit.tableId, (current) => setTableCell(current, 1, 0, 'Pear'))).toBe(false);
    expect(text()).toBe(left);
  });

  test('a table put back by undo is another table', ({ expect }) => {
    const { view, drawn, text, peer, peerInsert } = createEditor(TEXT);
    const [fruit] = drawn();
    peer(`${FRUIT.join('\n')}\n\n`, '');
    peerInsert('Keys.', `${FRUIT.join('\n')}\n\n`);
    expect(text()).toBe(TEXT);
    expect(getTableRange(view.state, fruit.tableId)).toBeUndefined();
    expect(drawn().map(({ tableId }) => tableId)).not.toContain(fruit.tableId);
  });

  test('what is typed in a row is written to that row when a peer puts a row over it', ({ expect }) => {
    const { view, drawn, text, peerInsert } = createEditor(TEXT);
    const [fruit] = drawn();
    // The peer's row takes the place the row typed in had.
    peerInsert(FRUIT[3], '| Date  | 7   | soft |\n');
    expect(editTable(view, fruit.tableId, draft(fruit, 2, 2, 'late'))).toBe(true);
    expect(text()).toBe(TEXT.replace(FRUIT[3], ['| Date  | 7   | soft |', '| Fig   | 12  | late |'].join('\n')));
  });

  test('what is typed in a cell is kept when a peer changes another cell of its row', ({ expect }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit] = drawn();
    peer('| Apple | 3   |', '| Apple | 4   |');
    expect(editTable(view, fruit.tableId, draft(fruit, 1, 2, 'late'))).toBe(true);
    expect(text()).toBe(TEXT.replace(FRUIT[2], '| Apple | 4   | late |'));
  });

  test('what is typed in a cell is written to it when a peer puts a column over its column', ({ expect }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit] = drawn();
    const wider = ['| Id  | Name  | Qty | Note |', '| --- | ----- | --- | ---- |', '| 1   | Apple | 3   | ripe |'];
    peer(FRUIT.join('\n'), [...wider, '| 2   | Fig   | 12  |      |'].join('\n'));
    expect(editTable(view, fruit.tableId, draft(fruit, 2, 2, 'late'))).toBe(true);
    expect(text()).toBe(TEXT.replace(FRUIT.join('\n'), [...wider, '| 2   | Fig   | 12  | late |'].join('\n')));
  });

  test('what is typed in a cell is written to it when a peer moves its column and changes a cell of it', ({
    expect,
  }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit] = drawn();
    const turned = ['| Note  | Name  | Qty |', '| ----- | ----- | --- |', '| fresh | Apple | 3   |'];
    peer(FRUIT.join('\n'), [...turned, '|       | Fig   | 12  |'].join('\n'));
    expect(editTable(view, fruit.tableId, draft(fruit, 2, 2, 'late'))).toBe(true);
    expect(text()).toBe(TEXT.replace(FRUIT.join('\n'), [...turned, '| late  | Fig   | 12  |'].join('\n')));
  });

  test('what is typed in a cell is written to it when the parse of a change stops before its table', ({ expect }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit, keys] = drawn();
    // Each look at the clock spends the parser's time budget, as a loaded machine does.
    let now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (now += 1_000));
    onTestFinished(() => clock.mockRestore());
    peer('Fruit.', 'Fruits.');
    expect(syntaxTree(view.state).length).toBeLessThan(view.state.doc.length);
    expect(editTable(view, fruit.tableId, draft(fruit, 2, 2, 'late'))).toBe(true);
    expect(editTable(view, keys.tableId, draft(keys, 1, 1, '2'))).toBe(true);
    clock.mockRestore();
    forceParsing(view, view.state.doc.length, 5_000);
    view.dispatch({ effects: widgetRebuildEffect.of(null) });
    expect(drawn().map(({ tableId }) => tableId)).toEqual([fruit.tableId, keys.tableId]);
    expect(text()).toBe(
      TEXT.replace('Fruit.', 'Fruits.').replace(FRUIT[3], '| Fig   | 12  | late |').replace('| 1     |', '| 2     |'),
    );
  });

  test('what is typed in a row is dropped when the row is not there to write it to', ({ expect }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit] = drawn();
    // The row typed in is gone, and the table ends a row sooner.
    peer(`\n${FRUIT[3]}`, '');
    const changed = text();
    expect(editTable(view, fruit.tableId, draft(fruit, 2, 2, 'late'))).toBe(false);
    expect(text()).toBe(changed);
  });

  test('an edit keeps the cells a row has past the header, which are no column', ({ expect }) => {
    const source = ['| A | B |', '| --- | --- |', '| 1 | 2 | extra |', '| 3 | 4 |'].join('\n');
    const { view, drawn, text } = createEditor(source);
    const [only] = drawn();
    expect(only.table.header).toEqual(['A', 'B']);
    expect(editTable(view, only.tableId, (current) => setTableCell(current, 2, 1, 'four'))).toBe(true);
    expect(text()).toBe(['| A   | B    |', '| --- | ---- |', '| 1   | 2    | extra |', '| 3   | four |'].join('\n'));
    expect(parseTable(text())?.header).toEqual(['A', 'B']);
  });

  test('a table inside a quote has no editor, and is not written', ({ expect }) => {
    const { view, drawn, text, peer } = createEditor(TEXT);
    const [fruit] = drawn();
    for (const line of FRUIT) {
      peer(line, `> ${line}`);
    }
    const quoted = text();
    expect(drawn().map(({ table }) => table.header)).toEqual([['Key', 'Value']]);
    expect(editTable(view, fruit.tableId, (current) => setTableCell(current, 1, 0, 'Pear'))).toBe(false);
    expect(text()).toBe(quoted);
  });

  test('a table the user puts around the caret is the one whose editor takes the caret', ({ expect }) => {
    const { view, drawn, text, peerInsert, caret } = createEditor(['Above.', '', '', 'Below.', '', ...KEYS].join('\n'));
    const [keys] = drawn();
    // A table the document opens with was put around no caret.
    expect(isTableCreated(view.state, keys.tableId)).toBe(false);
    caret('Above.\n\n'.length);
    insertTable(view);
    expect(text()).toContain('|  |  |  |\n| --- | --- | --- |');
    const [made] = drawn();
    expect(made.table.header).toEqual(['', '', '']);
    expect(isTableCreated(view.state, made.tableId)).toBe(true);
    expect(isTableCreated(view.state, keys.tableId)).toBe(false);
    // A table a peer makes is not: the caret is not in it.
    peerInsert('Below.', `${FRUIT.join('\n')}\n\n`);
    const fruit = drawn().find(({ table }) => table.header[0] === 'Name');
    expect(fruit && isTableCreated(view.state, fruit.tableId)).toBe(false);
    // Nor is the user's table once the caret is put elsewhere.
    insertTable(view, text().indexOf('Below.'));
    const again = drawn().find(({ tableId }) => isTableCreated(view.state, tableId));
    expect(again?.table.header).toEqual(['', '', '']);
    caret(0);
    expect(drawn().some(({ tableId }) => isTableCreated(view.state, tableId))).toBe(false);
  });

  test('a key that deletes from a caret beside a table deletes none of the table', ({ expect }) => {
    const { view, drawn, text, caret } = createEditor(TEXT);
    const [fruit] = drawn();
    const { from, to } = getTableRange(view.state, fruit.tableId) ?? { from: 0, to: 0 };
    // Backspace at the end of the table, and at the start of the line after it.
    for (const at of [to, to + 1]) {
      caret(at);
      expect(deleteCharBackward(view)).toBe(true);
      expect(deleteGroupBackward(view)).toBe(true);
      expect(text()).toBe(TEXT);
    }
    // Delete at the start of the table, and at the end of the line before it.
    for (const at of [from, from - 1]) {
      caret(at);
      expect(deleteCharForward(view)).toBe(true);
      expect(text()).toBe(TEXT);
    }
    // A line further off, the key deletes as it does anywhere.
    caret(TEXT.indexOf('Keys.'));
    deleteCharBackward(view);
    expect(text()).toBe(TEXT.replace('\n\nKeys.', '\nKeys.'));
  });

  test('a selection that covers a table is deleted with it, and a table shown as markdown is typed in', ({
    expect,
  }) => {
    const { view, drawn, text, caret } = createEditor(TEXT);
    const [fruit, keys] = drawn();
    const shown = getTableRange(view.state, keys.tableId) ?? { from: 0, to: 0 };
    view.dispatch({
      selection: { anchor: shown.to },
      effects: [tableSourceEffect.of(shown), widgetRebuildEffect.of(null)],
    });
    deleteCharBackward(view);
    expect(text()).toBe(TEXT.replace('| a   | 1     |', '| a   | 1     '));
    const range = getTableRange(view.state, fruit.tableId) ?? { from: 0, to: 0 };
    caret(range.from - 1, range.to + 1);
    deleteCharBackward(view);
    expect(text()).not.toContain('Apple');
    expect(text().startsWith('Fruit.\n\nKeys.')).toBe(true);
  });

  test('a table over a range kept as markdown has no editor, and has one again when the range goes', async ({
    expect,
  }) => {
    const { view, text } = createEditor(TEXT);
    /** The first line of each table whose markdown is in view. */
    const shown = () =>
      Array.from(view.contentDOM.querySelectorAll('.cm-line'))
        .map((line) => line.textContent ?? '')
        .filter((line) => line === FRUIT[0] || line === KEYS[0]);
    expect(shown()).toEqual([]);
    const kept = new Compartment();
    const at = text().indexOf('Apple');
    view.dispatch({ effects: StateEffect.appendConfig.of(kept.of(tableSourceRanges.of([{ from: at, to: at }]))) });
    await Promise.resolve();
    expect(shown()).toEqual([FRUIT[0]]);
    view.dispatch({ effects: kept.reconfigure([]) });
    await Promise.resolve();
    expect(shown()).toEqual([]);
  });

  test('Backspace after a table and Delete before it go into the table', ({ expect }) => {
    const crossings: TableCrossing[] = [];
    const { view, drawn, text, caret, press } = createEditor(TEXT, (crossing) => crossings.push(crossing));
    const [fruit] = drawn();
    const { from, to } = getTableRange(view.state, fruit.tableId) ?? { from: 0, to: 0 };
    caret(to + 1);
    expect(press('Backspace')).toBe(true);
    caret(from - 1);
    expect(press('Delete')).toBe(true);
    expect(crossings.map(({ edge }) => edge)).toEqual(['end', 'start']);
    expect(text()).toBe(TEXT);
    // With text selected the key is the text's.
    caret(from - 1, to + 1);
    expect(press('Backspace')).toBe(false);
    expect(crossings).toHaveLength(2);
  });
});
