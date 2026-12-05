//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { Plot } from 'wordgard/doc';
import { GardState } from 'wordgard/state';

import { createBasicExtensions } from './basic.ts';
import { fromMarkdownTable, toMarkdownTable } from './table.ts';

const firstTable = (html: string): Plot => {
  const state = GardState.create({ doc: html, config: createBasicExtensions({ tables: true }) });
  const table = state.doc.content.find((node) => node.name === 'Table');
  if (!(table instanceof Plot)) {
    throw new Error('No table.');
  }
  return table;
};

/** The first cell of a row. */
const firstCell = (table: Plot, row: number) => {
  const node = table.content[row];
  return node instanceof Plot ? node.content[0] : undefined;
};

const html = [
  '<table><tr><th>Crop</th><th style="text-align: center">Season</th></tr>',
  '<tr><td><strong>Tomatoes</strong></td><td>Summer</td></tr></table>',
].join('');

describe('table', () => {
  test('table as markdown', ({ expect }) => {
    expect(toMarkdownTable(firstTable(html))).toEqual({
      header: ['Crop', 'Season'],
      align: [undefined, 'center'],
      rows: [['Tomatoes', 'Summer']],
    });
  });

  test('round trip keeps unchanged cells', ({ expect }) => {
    const table = firstTable(html);
    const next = fromMarkdownTable(toMarkdownTable(table), table);
    expect(next.eq(table)).toBe(true);
  });

  test('edited cell, added row', ({ expect }) => {
    const table = firstTable(html);
    const markdown = toMarkdownTable(table);
    const next = fromMarkdownTable(
      {
        ...markdown,
        rows: [
          ['Tomatoes', 'Autumn'],
          ['Kale', ''],
        ],
      },
      table,
    );
    expect(toMarkdownTable(next)).toEqual({
      ...markdown,
      rows: [
        ['Tomatoes', 'Autumn'],
        ['Kale', ''],
      ],
    });
    // The bold cell is kept as it was.
    expect(next.content[1].eq(table.content[1])).toBe(false);
    expect(firstCell(next, 1)).toBe(firstCell(table, 1));
  });
});
