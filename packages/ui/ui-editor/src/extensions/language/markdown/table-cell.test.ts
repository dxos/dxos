//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { parseTableCell } from './table-cell.ts';

describe('parseTableCell', () => {
  test('plain text is one run, and an empty cell is none', ({ expect }) => {
    expect(parseTableCell('ripe')).toEqual([{ text: 'ripe' }]);
    expect(parseTableCell('')).toEqual([]);
  });

  test('marks are taken off and nest', ({ expect }) => {
    expect(parseTableCell('**ECHO: the common data model**')).toEqual([
      { text: 'ECHO: the common data model', bold: true },
    ]);
    expect(parseTableCell('a *b* ~~c~~ `d_e_f` **g _h_**')).toEqual([
      { text: 'a ' },
      { text: 'b', italic: true },
      { text: ' ' },
      { text: 'c', strike: true },
      { text: ' ' },
      { text: 'd_e_f', code: true },
      { text: ' ' },
      { text: 'g ', bold: true },
      { text: 'h', bold: true, italic: true },
    ]);
  });

  test('a link is its text', ({ expect }) => {
    expect(parseTableCell('see [the **docs**](https://dxos.org "Docs")')).toEqual([
      { text: 'see ' },
      { text: 'the ', url: 'https://dxos.org' },
      { text: 'docs', bold: true, url: 'https://dxos.org' },
    ]);
    expect(parseTableCell('https://dxos.org')).toEqual([{ text: 'https://dxos.org', url: 'https://dxos.org' }]);
  });

  test('what is no inline formatting stays as written', ({ expect }) => {
    for (const text of ['2 * 3 * 4', 'snake_case_name', '**open', '[x]', '# a_b', '- a_b', '> a_b', '![a](b.png)']) {
      expect(
        parseTableCell(text)
          .map(({ text }) => text)
          .join(''),
      ).toBe(text);
      expect(parseTableCell(text).every((run) => Object.keys(run).length === 1)).toBe(true);
    }
    expect(
      parseTableCell('\\*a\\*')
        .map(({ text }) => text)
        .join(''),
    ).toBe('*a*');
  });
});
