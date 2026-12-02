//
// Copyright 2026 DXOS.org
//

import { accountName } from '@dxos/pipeline-bank';

import { type ParsedMessage } from './pipeline.ts';

/** The statement-import columns, in order; a bank transaction leaves the securities columns empty. */
export const CSV_COLUMNS = [
  'date',
  'type',
  'symbol',
  'quantity',
  'price',
  'amount',
  'currency',
  'description',
  'account',
] as const;

export type CsvRow = Record<(typeof CSV_COLUMNS)[number], string>;

/** One statement row per parsed transaction; the description is the counterparty, else the mail's subject. */
export const toCsvRows = (parsed: readonly ParsedMessage[]): CsvRow[] =>
  parsed.map(({ notification }) => ({
    date: notification.date,
    type: notification.kind,
    symbol: '',
    quantity: '',
    price: '',
    amount: String(notification.amount),
    currency: notification.currency,
    description: notification.counterparty ?? notification.description,
    account: accountName(notification),
  }));

/** Quotes a field when RFC 4180 requires it: a comma, quote or line break inside. */
const quote = (value: string): string => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** Renders rows as CSV with a header line and CRLF line endings, as RFC 4180 specifies. */
export const toCsv = (rows: readonly CsvRow[]): string =>
  [CSV_COLUMNS.join(','), ...rows.map((row) => CSV_COLUMNS.map((column) => quote(row[column])).join(','))]
    .map((line) => `${line}\r\n`)
    .join('');

/** Renders rows as a fixed-width text table for a terminal. */
export const toTable = (rows: readonly CsvRow[]): string => {
  const columns = ['date', 'type', 'amount', 'currency', 'description', 'account'] as const;
  const widths = columns.map((column) => Math.max(column.length, ...rows.map((row) => row[column].length)));
  const line = (cells: readonly string[]) =>
    cells
      .map((cell, index) => (columns[index] === 'amount' ? cell.padStart(widths[index]) : cell.padEnd(widths[index])))
      .join('  ')
      .trimEnd();
  return [
    line(columns),
    line(widths.map((width) => '-'.repeat(width))),
    ...rows.map((row) => line(columns.map((column) => row[column]))),
  ].join('\n');
};
