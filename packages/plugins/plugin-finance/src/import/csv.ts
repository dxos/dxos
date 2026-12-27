//
// Copyright 2026 DXOS.org
//

import { Finance } from '#types';

/** One transaction read from a statement row, with a content-derived id that is stable across re-imports. */
export type StatementRow = {
  /** 1-based line of the row in the file. */
  readonly line: number;
  /** Hash of the normalised fields, suffixed with an occurrence counter for exact duplicates within the file. */
  readonly id: string;
  readonly kind: Finance.TransactionKind;
  /** ISO date (YYYY-MM-DD). */
  readonly date: string;
  /** Signed cash effect: negative for money leaving the account. */
  readonly amount: number;
  readonly currency?: string;
  readonly symbol?: string;
  readonly isin?: string;
  readonly quantity?: number;
  readonly price?: number;
  readonly commission?: number;
  readonly description?: string;
  readonly account?: string;
};

/** A row that could not be read, by its 1-based line in the file. */
export type StatementError = {
  readonly line: number;
  readonly reason: string;
};

export type ParsedStatement = {
  readonly rows: StatementRow[];
  readonly errors: StatementError[];
};

type Field =
  | 'date'
  | 'kind'
  | 'symbol'
  | 'isin'
  | 'quantity'
  | 'price'
  | 'amount'
  | 'currency'
  | 'commission'
  | 'description'
  | 'account';

/** Header spellings per field, compared after {@link normaliseHeader}. */
const ALIASES: Record<Field, readonly string[]> = {
  date: ['date', 'trade date', 'booking date', 'transaction date', 'value date', 'settlement date'],
  kind: ['type', 'kind', 'action', 'transaction type', 'activity'],
  symbol: ['symbol', 'ticker'],
  isin: ['isin'],
  quantity: ['quantity', 'qty', 'shares', 'units'],
  price: ['price', 'unit price', 'trade price'],
  amount: ['amount', 'net amount', 'value', 'total', 'net'],
  currency: ['currency', 'ccy'],
  commission: ['fee', 'fees', 'commission', 'commissions'],
  description: ['description', 'note', 'notes', 'details', 'memo'],
  account: ['account', 'account name'],
};

const FIELDS: readonly Field[] = [
  'date',
  'kind',
  'symbol',
  'isin',
  'quantity',
  'price',
  'amount',
  'currency',
  'commission',
  'description',
  'account',
];

const normaliseHeader = (header: string): string =>
  header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Action words, checked in order: tax before dividend so "dividend withholding tax" is tax, fee before buy so "buy commission" is a fee. */
const KIND_WORDS: ReadonlyArray<readonly [Finance.TransactionKind, RegExp]> = [
  ['tax', /\b(tax|withholding)\b/],
  ['dividend', /\bdividends?\b/],
  ['interest', /\binterest\b/],
  ['fee', /\b(fees?|commissions?)\b/],
  ['buy', /\b(buy|bought|purchase|purchased)\b/],
  ['sell', /\b(sell|sold|sale)\b/],
  ['deposit', /\b(deposit|deposited)\b/],
  ['withdrawal', /\b(withdrawal|withdraw|withdrawn)\b/],
  ['transfer', /\btransfer\b/],
  ['refund', /\brefund\b/],
  ['payment', /\b(payment|card)\b/],
];

/** The transaction kind an action word names; undefined when none matches. */
export const parseKind = (text: string): Finance.TransactionKind | undefined => {
  const normalised = text.toLowerCase();
  return KIND_WORDS.find(([, pattern]) => pattern.test(normalised))?.[0];
};

/**
 * A number as statements write it: thousands separators, decimal comma, a currency sign, parentheses for negatives.
 * With both `.` and `,` the later one is the decimal mark; with one of them alone, `decimalComma` (a `;`-delimited file)
 * decides, except that a value grouped exactly in threes (`1,234` / `1.234`) is read as thousands in the other style.
 */
export const parseNumber = (text: string, decimalComma: boolean): number | undefined => {
  let value = text.trim().replace(/[\s '’]/g, '');
  if (value === '' || value === '-') {
    return undefined;
  }
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1);
  }
  value = value.replace(/[^0-9.,+-]/g, '');
  if (value.startsWith('-')) {
    negative = !negative;
    value = value.slice(1);
  } else if (value.startsWith('+')) {
    value = value.slice(1);
  }
  if (value.endsWith('-')) {
    negative = !negative;
    value = value.slice(0, -1);
  }
  const comma = value.lastIndexOf(',');
  const dot = value.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    value = comma > dot ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
  } else if (comma >= 0) {
    const thousands = !decimalComma && /^\d{1,3}(,\d{3})+$/.test(value);
    value = thousands ? value.replace(/,/g, '') : value.replace(',', '.');
  } else if (dot >= 0) {
    const thousands = decimalComma && /^\d{1,3}(\.\d{3})+$/.test(value);
    if (thousands) {
      value = value.replace(/\./g, '');
    }
  }
  if (!/^\d*\.?\d+$/.test(value) && !/^\d+\.$/.test(value)) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? (negative ? -parsed : parsed) : undefined;
};

const pad = (value: number) => String(value).padStart(2, '0');

const isoFrom = (year: number, month: number, day: number): string | undefined => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? `${year}-${pad(month)}-${pad(day)}`
    : undefined;
};

/**
 * An ISO date from a statement date. Each separator names one order, so the reading never depends on the values:
 * `YYYY-MM-DD` (time ignored), then `DD.MM.YYYY` with dots, then `MM/DD/YYYY` with slashes (US order; a day-first
 * slashed file fails on days past the 12th rather than silently swapping).
 */
export const parseDate = (text: string): string | undefined => {
  const value = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(value);
  if (iso) {
    return isoFrom(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (dotted) {
    return isoFrom(Number(dotted[3]), Number(dotted[2]), Number(dotted[1]));
  }
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (slashed) {
    return isoFrom(Number(slashed[3]), Number(slashed[1]), Number(slashed[2]));
  }
  return undefined;
};

/** The delimiter the header line uses most, outside quotes. */
const detectDelimiter = (headerLine: string): string => {
  const counts = new Map<string, number>([
    [',', 0],
    [';', 0],
    ['\t', 0],
  ]);
  let quoted = false;
  for (const char of headerLine) {
    if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && counts.has(char)) {
      counts.set(char, (counts.get(char) ?? 0) + 1);
    }
  }
  return [...counts.entries()].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];
};

type CsvRecord = { readonly line: number; readonly cells: string[] };

/** RFC 4180 records, each with the line it starts on; quoted cells may hold delimiters, `""` and newlines. */
const tokenize = (text: string, delimiter: string): CsvRecord[] => {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        if (char === '\n') {
          line++;
        }
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') {
        index++;
      }
      cells.push(cell);
      records.push({ line: start, cells });
      cells = [];
      cell = '';
      line++;
      start = line;
    } else {
      cell += char;
    }
  }
  if (cell !== '' || cells.length > 0) {
    cells.push(cell);
    records.push({ line: start, cells });
  }
  return records.filter((record) => record.cells.some((value) => value.trim() !== ''));
};

/** 53-bit string hash (cyrb53); ids only need to be stable and collision-resistant within one portfolio. */
const hash = (text: string): string => {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

type RowFields = Omit<StatementRow, 'line' | 'id'>;

const contentKey = (row: RowFields): string =>
  [
    row.account?.toLowerCase() ?? '',
    row.date,
    row.kind,
    row.amount.toFixed(2),
    row.currency ?? '',
    row.symbol ?? '',
    row.isin ?? '',
    row.quantity ?? '',
    row.price ?? '',
    row.commission ?? '',
    row.description?.toLowerCase() ?? '',
  ].join('|');

/**
 * Parses a broker or bank CSV statement. Columns are found by header name ({@link ALIASES}); the delimiter (`,`, `;`
 * or tab) is the one the header uses most. Amounts are signed so money leaving the account is negative; a missing
 * amount is derived from quantity × price net of commission. Rows that cannot be read are reported, not thrown.
 */
export const parseStatement = (content: string): ParsedStatement => {
  const text = content.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const delimiter = detectDelimiter(firstLine);
  const decimalComma = delimiter === ';';
  const [header, ...records] = tokenize(text, delimiter);
  if (!header) {
    return { rows: [], errors: [{ line: 1, reason: 'The file is empty.' }] };
  }

  const columns = new Map<Field, number>();
  header.cells.forEach((cell, index) => {
    const name = normaliseHeader(cell);
    for (const field of FIELDS) {
      if (!columns.has(field) && ALIASES[field].includes(name)) {
        columns.set(field, index);
      }
    }
  });
  if (!columns.has('date')) {
    return { rows: [], errors: [{ line: header.line, reason: 'No date column in the header.' }] };
  }
  if (!columns.has('amount') && !(columns.has('quantity') && columns.has('price'))) {
    return {
      rows: [],
      errors: [{ line: header.line, reason: 'No amount column, nor quantity and price columns, in the header.' }],
    };
  }

  const rows: StatementRow[] = [];
  const errors: StatementError[] = [];
  const occurrences = new Map<string, number>();
  for (const { line, cells } of records) {
    const cell = (field: Field): string | undefined => {
      const index = columns.get(field);
      const value = index === undefined ? undefined : cells[index]?.trim();
      return value === '' ? undefined : value;
    };
    const number = (field: Field): { value?: number; invalid?: string } => {
      const value = cell(field);
      if (value === undefined) {
        return {};
      }
      const parsed = parseNumber(value, decimalComma);
      return parsed === undefined ? { invalid: `Unreadable ${field} "${value}".` } : { value: parsed };
    };

    const rawDate = cell('date');
    const date = rawDate === undefined ? undefined : parseDate(rawDate);
    if (!date) {
      errors.push({ line, reason: rawDate ? `Unreadable date "${rawDate}".` : 'Missing date.' });
      continue;
    }
    const numbers = {
      quantity: number('quantity'),
      price: number('price'),
      amount: number('amount'),
      commission: number('commission'),
    };
    const invalid = Object.values(numbers).find((entry) => entry.invalid !== undefined)?.invalid;
    if (invalid) {
      errors.push({ line, reason: invalid });
      continue;
    }
    const quantity = numbers.quantity.value;
    const price = numbers.price.value;
    const amount = numbers.amount.value;
    const commission = numbers.commission.value === undefined ? undefined : Math.abs(numbers.commission.value);
    const symbol = cell('symbol')?.toUpperCase();
    const isin = cell('isin')?.toUpperCase();

    const rawKind = cell('kind');
    const kind = rawKind
      ? (parseKind(rawKind) ?? 'other')
      : inferKind({ quantity, amount, security: !!(symbol ?? isin) });
    if (!kind) {
      errors.push({ line, reason: 'Missing type, and none follows from quantity or amount.' });
      continue;
    }

    const signed = signAmount(kind, { amount, quantity, price, commission });
    if (signed === undefined) {
      errors.push({ line, reason: 'Missing amount, and no quantity and price to derive it from.' });
      continue;
    }

    const currency = cell('currency')?.toUpperCase();
    const description = cell('description');
    const account = cell('account');
    const fields: RowFields = {
      kind,
      date,
      amount: signed,
      ...(currency ? { currency } : {}),
      ...(symbol ? { symbol } : {}),
      ...(isin ? { isin } : {}),
      ...(quantity === undefined
        ? {}
        : { quantity: kind === 'buy' || kind === 'sell' ? Math.abs(quantity) : quantity }),
      ...(price === undefined ? {} : { price: Math.abs(price) }),
      ...(commission === undefined ? {} : { commission }),
      ...(description ? { description } : {}),
      ...(account ? { account } : {}),
    };
    const key = contentKey(fields);
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    rows.push({ line, id: `csv-${hash(key)}${occurrence > 0 ? `-${occurrence}` : ''}`, ...fields });
  }
  return { rows, errors };
};

/** A row with no type: a signed quantity of a security is a trade, else a signed amount is cash in or out. */
const inferKind = ({
  quantity,
  amount,
  security,
}: {
  quantity?: number;
  amount?: number;
  security: boolean;
}): Finance.TransactionKind | undefined => {
  if (security && quantity !== undefined && quantity !== 0) {
    return quantity > 0 ? 'buy' : 'sell';
  }
  if (amount !== undefined && amount !== 0) {
    return amount > 0 ? 'deposit' : 'withdrawal';
  }
  return undefined;
};

/** The signed cash effect of a row; derived from quantity × price ± commission when the amount is missing. */
const signAmount = (
  kind: Finance.TransactionKind,
  { amount, quantity, price, commission }: { amount?: number; quantity?: number; price?: number; commission?: number },
): number | undefined => {
  if (amount !== undefined) {
    return Finance.signedAmount(kind, amount);
  }
  if (quantity === undefined || price === undefined) {
    return kind === 'fee' && commission !== undefined ? -commission : undefined;
  }
  const gross = Math.abs(quantity * price);
  const fee = commission ?? 0;
  switch (kind) {
    case 'buy':
      return -(gross + fee);
    case 'sell':
      return gross - fee;
    default:
      return Finance.signedAmount(kind, gross);
  }
};
