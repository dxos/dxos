//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';

import { Database, Ref } from '@dxos/echo';
import type * as EchoError from '@dxos/echo/Error';
import { Pipeline } from '@dxos/pipeline';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Ledger from '@dxos/plugin-finance/Ledger';
import * as Gmail from '@dxos/plugin-google/Gmail';

import * as BankStage from './BankStage.ts';
import { type Category } from './classify.ts';
import { toMessage } from './gmail.ts';
import { type Notification } from './parse.ts';
import { type TransactionKind } from './types.ts';

export { TRANSFER_KINDS } from './types.ts';

/** Foreign-key source of a transaction read from a Gmail notification; the key's id is the Gmail message id. */
export const GMAIL_SOURCE = 'gmail';

/** The steps of an import, in order. */
export const STAGES = ['scanned', 'classified', 'parsed', 'written'] as const;
export type Stage = (typeof STAGES)[number];

/** What became of one message. */
export type MessageResult = {
  readonly id: string;
  readonly from: string;
  readonly subject: string;
  readonly category: Category;
  /** The transaction it reports, when it is a transaction notification a template reads and its kind is wanted. */
  readonly notification?: Notification;
  /** The kind of a transaction it reports that the scan was not asked for (a card payment when only transfers are). */
  readonly filtered?: TransactionKind;
};

export type Summary = {
  /** Messages the search returned and were fetched. */
  readonly scanned: number;
  /** Transaction notifications parsed into a transaction. */
  readonly matched: number;
  /** Transactions written to ECHO by this run. */
  readonly added: number;
  /** Parsed transactions already recorded by an earlier run. */
  readonly skipped: number;
  /** Subjects of mail classified as a transaction that no template could read. */
  readonly unparsed: readonly string[];
  /** Parsed transactions left out because their kind was not asked for. */
  readonly filtered: number;
  readonly messages: readonly MessageResult[];
};

export type ScanOptions = {
  /** Gmail search, e.g. `from:(alerts@examplebank.com) newer_than:30d`. */
  readonly query: string;
  /** Upper bound on messages fetched. */
  readonly max?: number;
  /** Gmail user; `me` is the account the token belongs to. */
  readonly userId?: string;
  /** Transaction kinds to keep; others are parsed but left out. Omitted, every kind is kept. */
  readonly kinds?: readonly TransactionKind[];
  /** Called as each step completes, with the summary so far. */
  readonly onProgress?: (stage: Stage, summary: Summary) => void;
};

export type ImportOptions = ScanOptions & {
  /** Portfolio whose feed records the transactions and which parents the accounts; omitted, both go to the space. */
  readonly portfolio?: Finance.Portfolio;
};

/** A parsed transaction and the Gmail message that reported it. */
export type ParsedMessage = { readonly id: string; readonly notification: Notification };

/** The transaction notifications a scan parsed, in the order Gmail returned them. */
export const parsedMessages = (summary: Summary): readonly ParsedMessage[] =>
  summary.messages.flatMap(({ id, notification }) => (notification ? [{ id, notification }] : []));

const PAGE_SIZE = 50;

/** Identity of the account a notification belongs to: its bank and the last four digits it names. */
const accountId = (notification: Notification) => `${notification.institution}|${notification.last4 ?? ''}`;

/**
 * Searches Gmail and reads the matching messages in memory — no mailbox synced, nothing written — as the `Message`s
 * mail sync would store, then runs the classify and parse stages over them. Reports the `scanned`,
 * `classified` and `parsed` stages.
 */
export const scanBankNotifications = Effect.fnUntraced(function* ({
  query,
  max = 100,
  userId = 'me',
  kinds,
  onProgress,
}: ScanOptions): Effect.fn.Return<Summary, Gmail.ApiError, Gmail.Api> {
  const api = yield* Gmail.Api;
  let summary: Summary = { scanned: 0, matched: 0, added: 0, skipped: 0, unparsed: [], filtered: 0, messages: [] };
  const report = (stage: Stage, next: Partial<Summary>) => {
    summary = { ...summary, ...next };
    onProgress?.(stage, summary);
  };

  // Scan: page through the search, then fetch each match in full.
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = yield* api.listMessages(userId, query, Math.min(PAGE_SIZE, max - ids.length), pageToken);
    ids.push(...(page.messages ?? []).map(({ id }) => id));
    pageToken = page.nextPageToken;
  } while (pageToken !== undefined && ids.length < max);
  const messages = yield* Effect.forEach(ids, (id) => api.getMessage(userId, id).pipe(Effect.map(toMessage)));
  report('scanned', { scanned: ids.length });

  // Classify and parse: the same stages a Composer script runs over a synced Mailbox.
  const parsed: BankStage.Parsed[] = [];
  yield* Stream.fromIterable(messages).pipe(
    BankStage.classify,
    BankStage.parse,
    Pipeline.run({ sink: (item: BankStage.Parsed) => Effect.sync(() => void parsed.push(item)) }),
  );
  const results: MessageResult[] = parsed.map(({ mail, category, notification }) => {
    const base = { id: mail.id, from: mail.from, subject: mail.subject, category };
    return notification && kinds && !kinds.includes(notification.kind)
      ? { ...base, filtered: notification.kind }
      : { ...base, notification };
  });
  report('classified', {
    messages: results.map(({ id, from, subject, category }) => ({ id, from, subject, category })),
  });
  report('parsed', {
    messages: results,
    matched: results.filter(({ notification }) => notification !== undefined).length,
    filtered: results.filter(({ filtered }) => filtered !== undefined).length,
    unparsed: results
      .filter(({ category, notification, filtered }) => category === 'transaction' && !notification && !filtered)
      .map(({ subject }) => subject),
  });
  return summary;
});

/**
 * Reads bank notifications straight from Gmail with {@link scanBankNotifications} and records the transactions they
 * report as `Finance.Transaction`s, each keyed by its Gmail message id so a rerun adds nothing twice. Each account is
 * found or created by its bank and the card or account digits the notification names.
 */
export const importBankNotifications = Effect.fnUntraced(function* ({
  portfolio,
  onProgress,
  ...scan
}: ImportOptions): Effect.fn.Return<
  Summary,
  Gmail.ApiError | EchoError.EntityNotFoundError,
  Gmail.Api | Database.Service
> {
  const scanned = yield* scanBankNotifications({ ...scan, onProgress });
  const parsed = parsedMessages(scanned);

  // Write.
  const accounts = new Map<string, Finance.Account>();
  // Each account's rows go to that account's feed.
  const candidates = new Map<Finance.Account, Finance.Transaction[]>();
  for (const { id, notification } of parsed) {
    const key = accountId(notification);
    let account = accounts.get(key);
    if (!account) {
      account = yield* Ledger.findOrCreateAccount(BankStage.toAccountInput(notification), portfolio);
      accounts.set(key, account);
    }
    const rows = candidates.get(account) ?? [];
    candidates.set(account, rows);
    rows.push(
      Finance.makeTransaction({
        kind: notification.kind,
        date: notification.date,
        amount: notification.amount,
        currency: notification.currency,
        account: Ref.make(account),
        ...(notification.counterparty ? { counterparty: notification.counterparty } : {}),
        description: notification.description,
        key: { source: GMAIL_SOURCE, id },
      }),
    );
  }
  let added = 0;
  for (const [account, rows] of candidates) {
    added += yield* Ledger.appendTransactions(account, rows);
  }
  const summary = { ...scanned, added, skipped: parsed.length - added };
  onProgress?.('written', summary);
  return summary;
});
