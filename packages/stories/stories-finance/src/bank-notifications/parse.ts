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

const SYMBOLS: Record<string, string> = { '$': 'USD', '€': 'EUR', '£': 'GBP', 'zł': 'PLN', 'zl': 'PLN' };
const CODES = 'USD|EUR|GBP|CHF|CAD|AUD|JPY|SEK|NOK|DKK|PLN|CZK|HUF|RON';
// A thousands-grouped number (`1,234.56`, `1.234,56`, `1 234,56`, `1'234.50`) or a plain one (`42.17`, `12,50`); the
// lookbehind stops a match starting inside a longer number, such as a year just before an amount.
const NUMBER = String.raw`(?<![\d.,])(?:\d{1,3}(?:[., \u00a0'’]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const MONEY = new RegExp(
  [
    String.raw`([$€£])\s?[-−+]?(${NUMBER})`,
    String.raw`\b(${CODES})\s?[-−+]?(${NUMBER})`,
    String.raw`[-−+]?(${NUMBER})\s?(${CODES}|[$€£]|zł|zl\b)`,
  ].join('|'),
);

/**
 * Reads a number written with either convention: with both separators the last one is the decimal mark; with one,
 * it is the decimal mark only when exactly one or two digits follow it (`12,50`), else a thousands separator (`2.450`).
 */
export const parseNumber = (raw: string): number | undefined => {
  const value = raw.replace(/[\s'’]/g, '');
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
// Polish month names in the genitive (`28 listopada 2026`), by their first four letters.
const POLISH_MONTHS = ['styc', 'luty', 'marc', 'kwie', 'maja', 'czer', 'lipc', 'sier', 'wrze', 'paźd', 'list', 'grud'];
const MONTH_NAME = String.raw`(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)[a-z]*\.?`;
// A clock time after a date: `, 8:14 AM`, ` at 18:42`, ` o 10:15`, ` godz. 10:15`, `T08:14`.
const CLOCK = String.raw`(?:,?\s(?:at\s|o\s|godz\.?\s)?|T)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s?(AM|PM))?`;

const monthIndex = (name: string): number => {
  const lower = name.toLowerCase();
  const english = MONTHS.indexOf(lower.slice(0, 3));
  if (english >= 0) {
    return english + 1;
  }
  // `lutego` is the one genitive whose first four letters differ from the nominative.
  const polish = POLISH_MONTHS.indexOf(lower.startsWith('lut') ? 'luty' : lower.slice(0, 4));
  return polish + 1;
};

const pad = (value: number) => String(value).padStart(2, '0');

const isoDate = (year: number, month: number, day: number, hour?: number, minute?: number): string | undefined => {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return undefined;
  }
  const date = `${year}-${pad(month)}-${pad(day)}`;
  return hour === undefined || minute === undefined ? date : `${date}T${pad(hour)}:${pad(minute)}`;
};

/** A 12-hour clock read into 24-hour time; without a meridiem the hour is already 24-hour. */
const hourOf = (hour: string | undefined, meridiem: string | undefined): number | undefined => {
  if (hour === undefined) {
    return undefined;
  }
  if (meridiem === undefined) {
    return Number(hour);
  }
  return (Number(hour) % 12) + (meridiem.toUpperCase() === 'PM' ? 12 : 0);
};

type DateReader = (
  text: string,
  order: 'dmy' | 'mdy',
) => { readonly index: number; readonly date?: string } | undefined;

const DATE_READERS: readonly DateReader[] = [
  // `Nov 28, 2026 at 8:14 AM`.
  (text) => {
    const match = new RegExp(String.raw`\b${MONTH_NAME} (\d{1,2}),? (\d{4})(?:${CLOCK})?`, 'i').exec(text);
    if (!match) {
      return undefined;
    }
    const [, month, day, year, hour, minute, meridiem] = match;
    const date = isoDate(
      Number(year),
      monthIndex(month),
      Number(day),
      hourOf(hour, meridiem),
      minute === undefined ? undefined : Number(minute),
    );
    return { index: match.index, date };
  },
  // `27 Nov 2026, 13:05` and `28 listopada 2026 o 10:15`.
  (text) => {
    const match = new RegExp(String.raw`\b(\d{1,2}) ${MONTH_NAME},? (\d{4})(?:${CLOCK})?`, 'i').exec(text);
    if (!match) {
      return undefined;
    }
    const [, day, month, year, hour, minute, meridiem] = match;
    const date = isoDate(
      Number(year),
      monthIndex(month),
      Number(day),
      hourOf(hour, meridiem),
      minute === undefined ? undefined : Number(minute),
    );
    return { index: match.index, date };
  },
  // `2026-11-26 17:41` and `2026-11-26T17:41:05`.
  (text) => {
    const match = new RegExp(String.raw`\b(\d{4})-(\d{2})-(\d{2})(?:${CLOCK})?`).exec(text);
    if (!match) {
      return undefined;
    }
    const [, year, month, day, hour, minute] = match;
    const date = isoDate(
      Number(year),
      Number(month),
      Number(day),
      hour === undefined ? undefined : Number(hour),
      minute === undefined ? undefined : Number(minute),
    );
    return { index: match.index, date };
  },
  // `27.11.2026, 18:42` and a slashed date read in `order`.
  (text, order) => {
    const match = new RegExp(String.raw`\b(\d{1,2})([./])(\d{1,2})\2(\d{4})(?:${CLOCK})?`).exec(text);
    if (!match) {
      return undefined;
    }
    const [, first, separator, second, year, hour, minute, meridiem] = match;
    // A dotted date is day-first wherever it is written.
    const dayFirst = separator === '.' || order === 'dmy';
    const date = isoDate(
      Number(year),
      Number(dayFirst ? second : first),
      Number(dayFirst ? first : second),
      hourOf(hour, meridiem),
      minute === undefined ? undefined : Number(minute),
    );
    return { index: match.index, date };
  },
];

/**
 * The first date in `text`: `Nov 28, 2026 at 8:14 AM`, `27 Nov 2026`, `28 listopada 2026`, `2026-11-26 17:41`,
 * `27.11.2026, 18:42`, or a slashed date read in `order` (`28/11/2026` is day-first in the UK, month-first in the US).
 */
export const parseDate = (text: string, order: 'dmy' | 'mdy' = 'dmy'): string | undefined => {
  const found = DATE_READERS.flatMap((reader) => {
    const result = reader(text, order);
    return result?.date === undefined ? [] : [{ index: result.index, date: result.date }];
  });
  return found.sort((left, right) => left.index - right.index)[0]?.date;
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

/** Every bank-specific wording; other senders, and wording a bank's own template misses, go to {@link readGeneric}. */
export const TEMPLATES: readonly Template[] = [exampleBank, musterBank, sampleCreditUnion];

//
// Generic wording
//

/**
 * Kind phrases in English and Polish, tried in order: a refund or an ATM withdrawal also reads as a card payment, and
 * an incoming transfer as a transfer, so the narrower kinds come first. Polish stems carry no trailing `\b`, which
 * JavaScript only places next to ASCII letters.
 */
const KIND_PHRASES: readonly (readonly [Finance.TransactionKind, RegExp])[] = [
  ['refund', /\brefund|\bzwrot (?:transakcji|płatności|platnosci|na kart|środków|srodkow)|\bzwrot\b(?! za)/i],
  ['withdrawal', /\bATM\b|cash withdrawal|\bwithdr[ae]w|\bwypłat|\bwyplat|\bbankomat/i],
  [
    'deposit',
    /incoming (?:transfer|payment)|\byou received|\bmoney (?:received|in)\b|\bcredited to your (?:account|checking)|\bwpływ|\bwplyw|\bwpłynął|\bwplynal|\buznanie|przelew przychodz|\botrzyma(?:łeś|łaś|les|las|no|ny)/i,
  ],
  [
    'payment',
    /card (?:payment|transaction|purchase)|\bpurchase|\byou spent|\byou paid|\bpayment (?:of|at|to)\b|transakcj[aię] kart|płatnoś[ćc]i? kart|platnosc kart|autoryzacj[aię] kart|\bzakup|\bblik|\bzapłac|\bzaplac/i,
  ],
  [
    'transfer',
    /outgoing transfer|\byou sent|\btransfer (?:sent|to|of)\b|\bmoney sent|przelew wychodz|\bwysła(?:no|łeś|łaś|ny)|\bwyslan|zlecenie przelewu|przelew do\b|obciążenie|obciazenie/i,
  ],
];

// The words a prose counterparty ends before; Polish ones end in letters `\b` cannot see, hence the lookahead.
const NAME_END = String.raw`(?=\s+(?:on|with|using|via|into|to your|from your|z karty|z rach|kartą|karta|karte|dnia|w dniu|o godz|o \d|for|has|was|is)(?=\s|$)|[.;,](?:\s|$)|\s*$|\s+\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\s+\d{4}-\d{2}-\d{2})`;

/** Prose that names the counterparty after a preposition, by kind. */
const PROSE_COUNTERPARTY: Record<'in' | 'out', readonly RegExp[]> = {
  in: [String.raw`\bfrom (.+?)${NAME_END}`, String.raw`\bod (.+?)${NAME_END}`].map(
    (pattern) => new RegExp(pattern, 'gi'),
  ),
  out: [
    String.raw`\bbankomat(?:u|em)? (.+?)${NAME_END}`,
    String.raw`\b(?:at|w|u) (.+?)${NAME_END}`,
    String.raw`\b(?:to|do|na rzecz) (?!your\b|Twoj)(.+?)${NAME_END}`,
    String.raw`\bfrom (.+?)${NAME_END}`,
  ].map((pattern) => new RegExp(pattern, 'gi')),
};

const COUNTERPARTY_LABELS: Record<'in' | 'out', readonly string[]> = {
  in: ['Payer', 'Sender', 'From', 'Nadawca', 'Nazwa nadawcy', 'Od', 'Kontrahent'],
  out: [
    'Merchant',
    'Payee',
    'Recipient',
    'To',
    'Location',
    'Odbiorca',
    'Nazwa odbiorcy',
    'Sprzedawca',
    'Akceptant',
    'Miejsce',
    'Lokalizacja',
    'Kontrahent',
  ],
};
const AMOUNT_LABELS = ['Amount', 'Kwota transakcji', 'Kwota operacji', 'Kwota', 'Value', 'Wartość'];
const DATE_LABELS = ['Date', 'Data transakcji', 'Data operacji', 'Data', 'When'];
const ACCOUNT_LABELS = ['Card', 'Account', 'Karta', 'Rachunek', 'Konto', 'Numer karty', 'Nr karty'];
// A transfer's title often holds words such as `zwrot` that would otherwise read as the kind.
const TITLE_LINE = /^(?:Tytuł(?:em)?|Tytul(?:em)?|Title|Reference|Referencja|Opis)\s*:.*$/gim;
const TITLE_SENTENCE = /\b(?:Tytuł(?:em)?|Tytul(?:em)?|Title|Reference)\s*:(?:[^.\n]|\.(?=\d))*\.?/gi;
// A sentence naming a balance, whose amount is never the transaction's; a dot before a digit is a decimal mark.
const BALANCE = /(?:[^.\n]|\.(?=\d))*\b(?:saldo|dostępne|dostepne|available|balance)\b(?:[^.\n]|\.(?=\d))*\.?/gi;
// What a prose match picks up when the preposition belonged to something other than the counterparty.
const NOT_A_NAME = /^(?:your|you|twoj|twój|kart|card|rach|konto|account|the)\b/i;

/** The value of the first `Label: value` line among `labels`, matched case-insensitively. */
const labelled = (text: string, labels: readonly string[]): string | undefined => {
  for (const label of labels) {
    const value = new RegExp(`^${label}\\s*:\\s*(.+)$`, 'mi').exec(text)?.[1]?.trim();
    if (value) {
      return value;
    }
  }
  return undefined;
};

/**
 * Reads the English and Polish phrasing most banks share — a card payment, ATM withdrawal, incoming or outgoing
 * transfer, or refund — from labelled lines (`Kwota: 45,90 zł`) or one prose sentence (`You spent €12.50 at …`).
 */
const readGeneric = (subject: string, text: string): Reading | undefined => {
  const lines = text.replace(TITLE_LINE, '');
  const prose = oneLine(lines.replace(BALANCE, ' ')).replace(TITLE_SENTENCE, ' ');
  const kind = KIND_PHRASES.find(([, pattern]) => pattern.test(`${subject}\n${prose}`))?.[0];
  if (!kind) {
    return undefined;
  }
  const direction = kind === 'deposit' || kind === 'refund' ? 'in' : 'out';
  const labelledCounterparty = labelled(lines, COUNTERPARTY_LABELS[direction]);
  const proseCounterparty = PROSE_COUNTERPARTY[direction]
    .flatMap((pattern) => Array.from(prose.matchAll(pattern), (match) => match[1].trim()))
    .find((name) => name.length > 0 && name.length <= 60 && !NOT_A_NAME.test(name) && !parseMoney(name));
  const amount = labelled(lines, AMOUNT_LABELS);
  const date = labelled(lines, DATE_LABELS);
  const account = labelled(lines, ACCOUNT_LABELS);
  // Labelled values come first so the amount, digits and date are read from them before the prose.
  const source = amount ? [`Amount: ${amount}`, account ?? '', date ?? '', prose].join('\n') : prose;
  return {
    kind,
    counterparty: labelledCounterparty ?? proseCounterparty,
    accountKind: /\bcredit card|karta kredytowa|karty kredytowej/i.test(text) ? 'credit-card' : 'checking',
    source,
  };
};

//
// Senders
//

const domainOf = (from: string): string | undefined => /@([\w.-]+)/.exec(from)?.[1]?.toLowerCase();

/** Banks recognised by name or domain anywhere in the sender, so a real address and a fixture's both resolve. */
const KNOWN_BANKS: readonly (readonly [RegExp, string])[] = [
  [/\bpko\b|pkobp/i, 'PKO BP'],
  [/mbank/i, 'mBank'],
  [/revolut/i, 'Revolut'],
  [/\bING\b|ingbank|\bing\.pl/, 'ING'],
];

/** The bank a sender stands for: a known bank, else the sender's display name, else its domain. */
export const institutionOf = (from: string): string => {
  const known = KNOWN_BANKS.find(([pattern]) => pattern.test(from))?.[1];
  if (known) {
    return known;
  }
  const display = /^\s*"?([^"<]+?)"?\s*</.exec(from)?.[1]?.trim();
  return display || (domainOf(from) ?? (from.trim() || 'Unknown bank'));
};

const LAST4 = /(?:ending(?: in)?|końcówk[aiąę]|koncowk[aie]|\*+|•+|\.{2,}|x{2,})\s*(\d{4})\b/i;

/**
 * Parses a bank's transaction notification into the transaction it reports: with its own bank's template when the
 * sender is one, else with the generic English and Polish wording. `undefined` when neither reads it.
 */
export const parseNotification = (
  mail: Pick<MailText, 'from' | 'subject' | 'text' | 'received'>,
): Notification | undefined => {
  const domain = domainOf(mail.from);
  const template = TEMPLATES.find((candidate) => domain !== undefined && candidate.domains.includes(domain));
  const readers: readonly {
    readonly institution: string;
    readonly dateOrder: 'dmy' | 'mdy';
    readonly reading?: Reading;
  }[] = [
    ...(template
      ? [{ institution: template.institution, dateOrder: template.dateOrder, reading: template.read(mail.text) }]
      : []),
    // Slashed dates from an unknown sender are read day-first, as everywhere but the US writes them.
    {
      institution: template?.institution ?? institutionOf(mail.from),
      dateOrder: template?.dateOrder ?? 'dmy',
      reading: readGeneric(mail.subject, mail.text),
    },
  ];
  for (const { institution, dateOrder, reading } of readers) {
    const money = reading && parseMoney(reading.source);
    if (!reading || !money) {
      continue;
    }
    const last4 = LAST4.exec(reading.source)?.[1];
    // An outgoing transfer is the only kind whose sign the kind alone does not settle.
    const amount = reading.kind === 'transfer' ? -money.value : Finance.signedAmount(reading.kind, money.value);
    return {
      institution,
      kind: reading.kind,
      amount,
      currency: money.currency,
      counterparty: reading.counterparty,
      last4,
      accountKind: reading.accountKind,
      date: parseDate(reading.source, dateOrder) ?? mail.received.toISOString().slice(0, 10),
      description: mail.subject,
    };
  }
  return undefined;
};

const ACCOUNT_KIND_LABELS: Record<Finance.AccountKind, string> = {
  'brokerage': 'Brokerage',
  'checking': 'Checking',
  'savings': 'Savings',
  'credit-card': 'Card',
  'other': 'Account',
};

/** The name of the account a notification belongs to, e.g. `Example Bank Card 4821`; one per bank and digits. */
export const accountName = (notification: Notification): string =>
  `${notification.institution} ${ACCOUNT_KIND_LABELS[notification.accountKind]} ${notification.last4 ?? ''}`.trim();
