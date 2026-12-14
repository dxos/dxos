//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { STATEMENT_ROWS, statementPdf } from './statement.ts';

describe('statementPdf', () => {
  test('writes a PDF whose cross-reference table points at each object', ({ expect }) => {
    const pdf = new TextDecoder().decode(statementPdf());
    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.endsWith('%%EOF\n')).toBe(true);

    const startxref = Number(/startxref\n(\d+)\n/.exec(pdf)?.[1]);
    expect(pdf.slice(startxref).startsWith('xref\n')).toBe(true);
    const offsets = [...pdf.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map(([, offset]) => Number(offset));
    expect(offsets).toHaveLength(8);
    offsets.forEach((offset, index) => expect(pdf.slice(offset).startsWith(`${index + 1} 0 obj\n`)).toBe(true));

    const length = Number(/\/Length (\d+) >>\nstream\n/.exec(pdf)?.[1]);
    const stream = pdf.slice(pdf.indexOf('stream\n') + 'stream\n'.length);
    expect(stream.slice(length)).toMatch(/^\nendstream/);
  });

  test('prints every activity row', ({ expect }) => {
    const pdf = new TextDecoder().decode(statementPdf());
    for (const row of STATEMENT_ROWS) {
      expect(pdf).toContain(row.id);
      expect(pdf).toContain(row.description?.replace(/[()\\]/g, (char) => `\\${char}`));
    }
    expect(pdf).toContain('Closing cash balance');
    expect(pdf).toContain('1,266.21');
  });
});
