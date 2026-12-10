//
// Copyright 2026 DXOS.org
//

import * as XLSX from '@e965/xlsx';
import * as Effect from 'effect/Effect';
import { zipSync } from 'fflate';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { listEntries, readEntries, readEntry } from './archive.ts';
import { contentKind } from './kind.ts';
import { readTable, readTables } from './table.ts';

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** Excel's day count for a wall-clock time, as a workbook stores a date. */
const serial = (iso: string) => (Date.parse(`${iso}Z`) - EXCEL_EPOCH) / 86_400_000;

/** A workbook with dates and decimals stored as numbers and typed only by their cell formats. */
const workbook = (bookType: XLSX.BookType): Uint8Array => {
  const sheet: XLSX.WorkSheet = {
    '!ref': 'A1:C3',
    'A1': { t: 's', v: 'Time' },
    'B1': { t: 's', v: 'Amount' },
    'C1': { t: 's', v: 'Comment' },
    'A2': { t: 'n', v: serial('2026-10-15T14:30:00'), z: 'dd.mm.yyyy hh:mm:ss' },
    'B2': { t: 'n', v: 12.34, z: '#,##0.00' },
    'C2': { t: 's', v: 'DIVIDENT' },
    'A3': { t: 'n', v: serial('2026-10-31T00:00:00'), z: 'yyyy-mm-dd' },
    'B3': { t: 'n', v: -1234.5, z: '0.00' },
    'C3': { t: 's', v: '1,234.50' },
  };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Cash');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Symbol'], ['AAPL']]), 'Positions');
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType }));
};

const encode = (text: string) => new TextEncoder().encode(text);

const PDF = encode('%PDF-1.4\n%%EOF\n');

describe('readTable', () => {
  test('reads an xlsx with dates and decimals typed by their formats', async ({ expect }) => {
    const table = await EffectEx.runPromise(readTable({ bytes: workbook('xlsx'), name: 'cash.xlsx' }));
    expect(table).toEqual({
      sheets: ['Cash', 'Positions'],
      sheet: 'Cash',
      header: ['Time', 'Amount', 'Comment'],
      rows: [
        ['2026-10-15T14:30:00', 12.34, 'DIVIDENT'],
        ['2026-10-31', -1234.5, '1,234.50'],
      ],
    });
  });

  test('reads a legacy xls', async ({ expect }) => {
    const table = await EffectEx.runPromise(readTable({ bytes: workbook('biff8'), name: 'cash.xls' }));
    expect(table.rows).toEqual([
      ['2026-10-15T14:30:00', 12.34, 'DIVIDENT'],
      ['2026-10-31', -1234.5, '1,234.50'],
    ]);
  });

  test('reads a named sheet, and every sheet in order', async ({ expect }) => {
    const bytes = workbook('xlsx');
    const positions = await EffectEx.runPromise(readTable({ bytes, sheet: 'Positions' }));
    expect(positions).toMatchObject({ sheet: 'Positions', header: ['Symbol'], rows: [['AAPL']] });
    const all = await EffectEx.runPromise(readTables({ bytes }));
    expect(all.map((table) => table.sheet)).toEqual(['Cash', 'Positions']);
  });

  test('names the sheets when the one asked for is missing', async ({ expect }) => {
    const error = await EffectEx.runPromise(Effect.flip(readTable({ bytes: workbook('xlsx'), sheet: 'Nope' })));
    expect(error.message).toContain('"Cash", "Positions"');
  });

  test('reads a csv: plain decimals are numbers, dates and formatted numbers stay as written', async ({ expect }) => {
    const csv = 'Date,Amount,Note\n01/02/2026,-12.50,"1,234.50"\n2026-10-15,7,\n\n';
    const table = await EffectEx.runPromise(readTable({ bytes: encode(csv), name: 'export.csv' }));
    expect(table).toEqual({
      sheets: ['Sheet1'],
      sheet: 'Sheet1',
      header: ['Date', 'Amount', 'Note'],
      rows: [
        ['01/02/2026', -12.5, '1,234.50'],
        ['2026-10-15', 7, null],
      ],
    });
  });

  // The File skill's instructions tell the model to split on these rows; this pins what it is told.
  test('a csv of several tables keeps each later header row inside rows', async ({ expect }) => {
    const csv =
      '"ClientAccountID","ReportDate","Cash"\n"U0000001","20261204","12500.5"\n' +
      '"ClientAccountID","Symbol","Quantity","MarkPrice"\n"U0000001","ACME","007","180"\n';
    const table = await EffectEx.runPromise(readTable({ bytes: encode(csv), name: 'flex.csv' }));
    // Every row is as wide as the widest table: narrower ones are padded.
    expect(table.header).toEqual(['ClientAccountID', 'ReportDate', 'Cash', '']);
    expect(table.rows).toEqual([
      ['U0000001', 20261204, 12500.5, null],
      ['ClientAccountID', 'Symbol', 'Quantity', 'MarkPrice'],
      ['U0000001', 'ACME', 7, 180],
    ]);
  });

  test('reads a tsv', async ({ expect }) => {
    const table = await EffectEx.runPromise(readTable({ bytes: encode('a\tb\n1,5\t2.5\n'), name: 'export.tsv' }));
    expect(table.rows).toEqual([['1,5', 2.5]]);
  });
});

describe('zip archives', () => {
  const archive = zipSync({
    'export/cash.xlsx': workbook('xlsx'),
    'export/README.pdf': PDF,
    'export/notes.txt': encode('hello'),
  });

  test('lists the entries with their kinds', async ({ expect }) => {
    const entries = await EffectEx.runPromise(listEntries(archive));
    expect(entries).toEqual([
      { path: 'export/cash.xlsx', size: expect.any(Number), kind: 'table' },
      { path: 'export/README.pdf', size: PDF.byteLength, kind: 'pdf' },
      { path: 'export/notes.txt', size: 5, kind: 'text' },
    ]);
  });

  test('reads an xlsx entry through the table reader, and a pdf entry as its bytes', async ({ expect }) => {
    const xlsx = await EffectEx.runPromise(readEntry(archive, 'export/cash.xlsx'));
    const table = await EffectEx.runPromise(readTable({ bytes: xlsx, name: 'export/cash.xlsx' }));
    expect(table.rows[0]).toEqual(['2026-10-15T14:30:00', 12.34, 'DIVIDENT']);
    expect(await EffectEx.runPromise(readEntry(archive, 'export/README.pdf'))).toEqual(PDF);
  });

  test('unpacks every entry only while they fit the limit together', async ({ expect }) => {
    const small = await EffectEx.runPromise(readEntries(archive, 1024 * 1024));
    expect(Object.keys(small.files ?? {})).toEqual(['export/cash.xlsx', 'export/README.pdf', 'export/notes.txt']);
    const large = await EffectEx.runPromise(readEntries(archive, 10));
    expect(large.files).toBeUndefined();
    expect(large.listed).toHaveLength(3);
  });

  test('names the entries when the one asked for is missing', async ({ expect }) => {
    const error = await EffectEx.runPromise(Effect.flip(readEntry(archive, 'cash.xlsx')));
    expect(error.message).toContain('"export/cash.xlsx"');
  });
});

describe('contentKind', () => {
  test('trusts a specific media type, else the extension', ({ expect }) => {
    expect(contentKind('application/zip', 'x.bin')).toBe('archive');
    expect(contentKind('text/csv', undefined)).toBe('table');
    expect(contentKind('application/octet-stream', 'statement.XLSX')).toBe('table');
    expect(contentKind('image/svg+xml', 'logo.svg')).toBe('binary');
    expect(contentKind(undefined, 'blob')).toBe('binary');
  });
});
