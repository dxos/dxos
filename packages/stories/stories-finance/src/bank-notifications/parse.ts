//
// Copyright 2026 DXOS.org
//

import * as Finance from '@dxos/plugin-finance/Finance';

import { type MailText } from './message.ts';

/** One transaction a bank notification reports. */
export type Notification = {
  readonly institution: string;
  readonly kind: Finance.TransactionKind;
  /** Signed cash effect: negative for money leaving the account. */
  readonly amount: number;
  /** ISO 4217. */
  readonly currency: string;
  readonly counterparty?: string;
  /** Last four digits of the card or account the notification names. */
  readonly last4?: string;
  readonly accountKind: Finance.AccountKind;
  /** ISO date (`2026-11-28`) or local date-time (`2026-11-28T08:14`). */
  readonly date: string;
  readonly description: string;
};

//
// Amounts
//

const SYMBOLS: Record<string, string> = { '$': 'USD', '€': 'EUR', '£': 'GBP' };
const CODES = 'USD|EUR|GBP|CHF|CAD|AUD|JPY|SEK|NOK|DKK|PLN';
// A thousands-grouped number (`1,234.56`, `1.234,56`, `1 234,56`) or a plain one (`42.17`, `12,50`).
const NUMBER = String.raw`\d{1,3}(?:[.,  ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
const MONEY = new RegExp(
  [
    String.raw`([$€£])\s?(${NUMBER})`,
    String.raw`\b(${CODES})\s?[-−+]?(${NUMBER})`,
    String.raw`[-−+]?(${NUMBER})\s?(${CODES}|[$€£])`,
  ].join('|'),
);

/**
 * Reads a number written with either convention: with both separators the last one is the decimal mark; with one,
 * it is the decimal mark only when exactly one or two digits follow it (`12,50`), else a thousands separator (`2.450`).
 */
export const parseNumber = (raw: string): number | undefined => {
  const value = raw.replace(/[\s ]/g, '');
  const lastDot = value.lastIndexOf('.');
  const lastComma = value.lastIndexOf(',');
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? '.' : ',';
    const thousands = decimal === '.' ? ',' : '.';
    normalized = value.split(thousands).join('').replace(decimal, '.');
  } else if (lastDot >= 0 || lastComma >= 0) {
    const separator = lastDot >= 0 ? '.' : ',';
    const groups = value.split(separator);
    const isDecimal = groups.length === 2 && groups[1].length <= 2;
    normalized = isDecimal ? groups.join('.') : groups.join('');
  } else {
    normalized = value;
  }
  const parsed = Number(normalized);
  return /^\d+(\.\d+)?$/.test(normalized) && Number.isFinite(parsed) ? parsed : undefined;
};

/** The first amount of money in `text`, as a magnitude and an ISO currency code. */
export const parseMoney = (text: string): { readonly value: number; readonly currency: string } | undefined => {
  const match = MONEY.exec(text);
  if (!match) {
    return undefined;
  }
  const [, symbol, symbolNumber, code, codeNumber, trailingNumber, trailingUnit] = match;
  const raw = symbolNumber ?? codeNumber ?? trailingNumber;
  const unit = symbol ?? code ?? trailingUnit;
  const value = raw === undefined ? undefined : parseNumber(raw);
  const currency = unit === undefined ? undefined : (SYMBOLS[unit] ?? unit);
  return value === undefined || currency === undefined ? undefined : { value, currency };
};

//
// Dates
//

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const pad = (value: number) => String(value).padStart(2, '0');

const isoDate = (year: number, month: number, day: number, hour?: number, minute?: number): string | undefined => {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return undefined;
  }
  const date = `${year}-${pad(month)}-${pad(day)}`;
  return hour === undefined || minute === undefined ? date : `${date}T${pad(hour)}:${pad(minute)}`;
};

/**
 * The first date in `text`: `Nov 28, 2026 at 8:14 AM`, `27.11.2026, 18:42`, or a slashed date read in `order`
 * (`28/11/2026` is day-first in the UK, month-first in the US).
 */
export const parseDate = (text: string, order: 'dmy' | 'mdy' = 'dmy'): string | undefined => {
  const named =
    /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2}),? (\d{4})(?:,? (?:at )?(\d{1,2}):(\d{2})\s?(AM|PM)?)?/i.exec(
      text,
    );
  if (named) {
    const [, month, day, year, hour, minute, meridiem] = named;
    const hours = hour === undefined ? undefined : (Number(hour) % 12) + (meridiem?.toUpperCase() === 'PM' ? 12 : 0);
    const clock = meridiem === undefined && hour !== undefined ? Number(hour) : hours;
    return isoDate(
      Number(year),
      MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1,
      Number(day),
      clock,
      minute === undefined ? undefined : Number(minute),
    );
  }
  const numeric = /\b(\d{1,2})([./])(\d{1,2})\2(\d{4})(?:,? (?:at )?(\d{1,2}):(\d{2}))?/.exec(text);
  if (numeric) {
    const [, first, separator, second, year, hour, minute] = numeric;
    // A dotted date is day-first wherever it is written.
    const dayFirst = separator === '.' || order === 'dmy';
    return isoDate(
      Number(year),
      Number(dayFirst ? second : first),
      Number(dayFirst ? first : second),
      hour === undefined ? undefined : Number(hour),
      minute === undefined ? undefined : Number(minute),
    );
  }
  return undefined;
};

//
// Templates
//

/** What a template reads from a notification; the rest of a {@link Notification} is filled in around it. */
type Reading = {
  readonly kind: Finance.TransactionKind;
  readonly counterparty?: string;
  readonly accountKind: Finance.AccountKind;
  /** The text the amount, date and account digits are read from. */
  readonly source: string;
};

/** One bank's notification wording. */
type Template = {
  readonly institution: string;
  /** Sender domains the bank mails from. */
  readonly domains: readonly string[];
  readonly dateOrder: 'dmy' | 'mdy';
  readonly read: (text: string) => Reading | undefined;
};

/** The first rule whose pattern matches, read into its kind and counterparty. */
const firstMatch = (
  text: string,
  rules: readonly { readonly pattern: RegExp; readonly kind: Finance.TransactionKind }[],
): { readonly kind: Finance.TransactionKind; readonly counterparty?: string } | undefined => {
  for (const { pattern, kind } of rules) {
    const match = pattern.exec(text);
    if (match) {
      return { kind, counterparty: match[1]?.trim() };
    }
  }
  return undefined;
};

/** One sentence per line of prose, so a pattern never spans two notifications' worth of text. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ');

/** Example Bank (US): one prose sentence, US number format, month-name dates. */
const exampleBank: Template = {
  institution: 'Example Bank',
  domains: ['examplebank.com'],
  dateOrder: 'mdy',
  read: (text) => {
    const line = oneLine(text);
    const found = firstMatch(line, [
      { pattern: /\bA purchase of .+? was made at (.+?) on /i, kind: 'payment' },
      { pattern: /\bA refund of .+? from (.+?) was credited/i, kind: 'refund' },
      { pattern: /\bAn ATM withdrawal of .+? was made from your .+? at (ATM .+?)\./i, kind: 'withdrawal' },
      { pattern: /\bA deposit of .+? from (.+?) was received/i, kind: 'deposit' },
      { pattern: /\bYou sent .+? to (.+?) from your/i, kind: 'transfer' },
    ]);
    return found && { ...found, accountKind: /card ending in/i.test(line) ? 'credit-card' : 'checking', source: line };
  },
};

/** Muster Bank (EU): an HTML table of labelled fields under a heading, EU number format, dotted dates. */
const musterBank: Template = {
  institution: 'Muster Bank',
  domains: ['musterbank.example'],
  dateOrder: 'dmy',
  read: (text) => {
    const field = (label: string) => new RegExp(`^${label}: (.+)$`, 'mi').exec(text)?.[1]?.trim();
    const headings: readonly [RegExp, Finance.TransactionKind, string][] = [
      [/^Card payment$/im, 'payment', 'Merchant'],
      [/^Cash withdrawal$/im, 'withdrawal', 'Location'],
      [/^Incoming transfer$/im, 'deposit', 'Payer'],
      [/^Outgoing transfer$/im, 'transfer', 'Payee'],
      [/^Refund$/im, 'refund', 'Merchant'],
    ];
    const heading = headings.find(([pattern]) => pattern.test(text));
    const amount = field('Amount');
    if (!heading || !amount) {
      return undefined;
    }
    const [, kind, counterpartyLabel] = heading;
    const account = field('Account') ?? field('Card') ?? '';
    return {
      kind,
      counterparty: field(counterpartyLabel),
      accountKind: 'checking',
      source: [`Amount: ${amount}`, `Account: ${account}`, `Date: ${field('Date') ?? ''}`].join('\n'),
    };
  },
};

/** Sample Credit Union (UK): ISO currency codes, day-first slashed dates. */
const sampleCreditUnion: Template = {
  institution: 'Sample Credit Union',
  domains: ['samplecu.example'],
  dateOrder: 'dmy',
  read: (text) => {
    const line = oneLine(text);
    const found = firstMatch(line, [
      { pattern: /\bYou spent .+? at (.+?) on \d/i, kind: 'payment' },
      { pattern: /\bYou received .+? from (.+?) into /i, kind: 'deposit' },
      { pattern: /\bwas refunded by (.+?) to /i, kind: 'refund' },
      { pattern: /\bYou withdrew .+? at (.+?) with /i, kind: 'withdrawal' },
    ]);
    return found && { ...found, accountKind: /card ending/i.test(line) ? 'credit-card' : 'checking', source: line };
  },
};

/** Every bank wording the parser reads. */
export const TEMPLATES: readonly Template[] = [exampleBank, musterBank, sampleCreditUnion];

const domainOf = (from: string): string | undefined => /@([\w.-]+)/.exec(from)?.[1]?.toLowerCase();

/**
 * Parses a bank's transaction notification into the transaction it reports, trying the sender's bank first and then
 * every other wording. `undefined` when no template reads it.
 */
export const parseNotification = (
  mail: Pick<MailText, 'from' | 'subject' | 'text' | 'received'>,
): Notification | undefined => {
  const domain = domainOf(mail.from);
  const ordered = [
    ...TEMPLATES.filter((template) => domain !== undefined && template.domains.includes(domain)),
    ...TEMPLATES.filter((template) => domain === undefined || !template.domains.includes(domain)),
  ];
  for (const template of ordered) {
    const reading = template.read(mail.text);
    const money = reading && parseMoney(reading.source);
    if (!reading || !money) {
      continue;
    }
    const last4 = /(?:ending(?: in)?|\*{2,}|•+)\s*(\d{4})\b/i.exec(reading.source)?.[1];
    // An outgoing transfer is the only kind whose sign the kind alone does not settle.
    const amount = reading.kind === 'transfer' ? -money.value : Finance.signedAmount(reading.kind, money.value);
    return {
      institution: template.institution,
      kind: reading.kind,
      amount,
      currency: money.currency,
      counterparty: reading.counterparty,
      last4,
      accountKind: reading.accountKind,
      date: parseDate(reading.source, template.dateOrder) ?? mail.received.toISOString().slice(0, 10),
      description: mail.subject,
    };
  }
  return undefined;
};
