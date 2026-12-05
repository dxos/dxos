//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { BaseError } from '@dxos/errors';

import { type FileOperation } from '#types';

export class TableReadError extends BaseError.extend('TableReadError', 'Could not read the spreadsheet.') {}

export type TableSource = {
  readonly bytes: Uint8Array;
  /** The file's name, whose extension says whether it is CSV or TSV. */
  readonly name?: string;
  /** The sheet to read; the first when absent. */
  readonly sheet?: string;
};

/**
 * Reads one sheet of an XLSX, XLS (BIFF), ODS, CSV or TSV file. A workbook's cells are typed by the file's own formats:
 * a serial number styled as a date is a date, a number is the number stored, whatever format shows it. A CSV carries no
 * types, so its cells are text, except that a plain decimal (`-1234.5`) is a number; its dates stay as written.
 */
export const readTable = ({ bytes, name, sheet }: TableSource): Effect.Effect<FileOperation.Table, TableReadError> =>
  Effect.gen(function* () {
    // Imported here so the parser loads with the first spreadsheet read, not with the app.
    const XLSX = yield* Effect.tryPromise({
      try: () => import('@e965/xlsx'),
      catch: (cause) => new TableReadError({ cause }),
    });
    const delimiter = delimiterOf(name);
    const workbook = yield* Effect.try({
      try: () =>
        delimiter === undefined
          ? XLSX.read(bytes, { type: 'array', cellDates: true, UTC: true, dense: true })
          : // `raw` keeps every field as written: guessing dates reads 01/02 as January in one locale, February in another.
            XLSX.read(new TextDecoder().decode(bytes), { type: 'string', raw: true, FS: delimiter, dense: true }),
      catch: (cause) => new TableReadError({ cause }),
    });
    const sheets = workbook.SheetNames;
    const chosen = sheet ?? sheets[0];
    const worksheet = chosen === undefined ? undefined : workbook.Sheets[chosen];
    if (chosen === undefined || worksheet === undefined) {
      return yield* Effect.fail(
        new TableReadError({
          context: { sheet: chosen, sheets },
          message: `No sheet named "${chosen}"; the workbook has ${sheets.map((name) => `"${name}"`).join(', ')}.`,
        }),
      );
    }
    const raw: unknown[][] = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
      UTC: true,
    });
    const rows = raw
      .map((row) => row.map((value) => toCell(value, delimiter !== undefined)))
      .filter((row) => row.some((cell) => cell !== null));
    const [header = [], ...body] = rows;
    return {
      sheets,
      sheet: chosen,
      header: header.map((cell) => (cell === null ? '' : String(cell))),
      rows: body,
    } satisfies FileOperation.Table;
  });

/** Every sheet of a workbook, in order. */
export const readTables = (source: Omit<TableSource, 'sheet'>): Effect.Effect<FileOperation.Table[], TableReadError> =>
  readTable(source).pipe(
    Effect.flatMap((first) =>
      Effect.forEach(first.sheets, (sheet) =>
        sheet === first.sheet ? Effect.succeed(first) : readTable({ ...source, sheet }),
      ),
    ),
  );

const delimiterOf = (name: string | undefined): string | undefined => {
  const extension = /\.([^.]+)$/.exec(name ?? '')?.[1].toLowerCase();
  return extension === 'csv' ? ',' : extension === 'tsv' ? '\t' : undefined;
};

const PLAIN_DECIMAL = /^-?\d+(?:\.\d+)?$/;

const toCell = (value: unknown, delimited: boolean): FileOperation.Cell => {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return isoDate(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  const text = String(value);
  if (!delimited) {
    return text;
  }
  const trimmed = text.trim();
  return trimmed === '' ? null : PLAIN_DECIMAL.test(trimmed) ? Number(trimmed) : text;
};

/**
 * The date as written in the cell: a workbook's dates carry no time zone, and the parser reads them as UTC so none is
 * applied. A date at midnight is a day.
 */
const isoDate = (date: Date): string => {
  const iso = date.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 19);
};

/** A sheet as text a model can read: tab-separated rows under a line naming the sheet. */
export const renderTable = (table: FileOperation.Table): string => {
  const line = (cells: readonly FileOperation.Cell[]) =>
    cells.map((cell) => (cell === null ? '' : String(cell))).join('\t');
  return [`Sheet "${table.sheet}" (${table.rows.length} rows)`, line(table.header), ...table.rows.map(line)].join('\n');
};
