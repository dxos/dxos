//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { Stage } from '@dxos/pipeline';
import { type Message } from '@dxos/types';

import { type Category, classify as classifyMail } from './classify.ts';
import { type MailText, toMailText } from './mail.ts';
import { type Notification, accountName, parseNotification } from './parse.ts';
import { type AccountInput, type TransactionInput, type TransactionKind, TRANSFER_KINDS } from './types.ts';

/** A message with a text body, and what kind of bank mail it is. */
export type Classified = {
  readonly message: Message.Message;
  readonly mail: MailText;
  readonly category: Category;
};

/** A classified message with the transaction it reports; none when it is not transaction mail or no template reads it. */
export type Parsed = Classified & { readonly notification?: Notification };

/** A message that reports a transaction. */
export type Notified = Classified & { readonly notification: Notification };

/** One transaction to record, with the account it belongs to: the two inputs `FinanceOperation.AddTransactions` takes. */
export type BankTransaction = { readonly account: AccountInput; readonly transaction: TransactionInput };

/** The transactions of one account, as one `FinanceOperation.AddTransactions` call records them. */
export type AccountTransactions = {
  readonly account: AccountInput;
  readonly transactions: readonly TransactionInput[];
};

/** Whether `parsed` read a transaction that no template could: transaction mail with no notification. */
export const isUnparsed = (parsed: Parsed): boolean => parsed.category === 'transaction' && !parsed.notification;

/** The account a notification belongs to, found or created by its bank and the digits it names. */
export const toAccountInput = (notification: Notification): AccountInput => ({
  name: accountName(notification),
  institution: notification.institution,
  kind: notification.accountKind,
  currency: notification.currency,
  ...(notification.last4 ? { number: `•••• ${notification.last4}` } : {}),
});

/** The transaction a notification reports, keyed by the message id so a re-import adds nothing. */
export const toTransaction = (id: string, notification: Notification): TransactionInput => ({
  kind: notification.kind,
  date: notification.date,
  amount: notification.amount,
  currency: notification.currency,
  ...(notification.counterparty ? { counterparty: notification.counterparty } : {}),
  description: notification.description,
  id,
});

/** Reads each message's text and classifies it; a message with no text body is dropped. */
export const classify: Stage.Stage<Message.Message, Classified> = Stage.map(
  'bank.classify',
  (message: Message.Message) =>
    Effect.sync(() => {
      const mail = toMailText(message);
      return mail && { message, mail, category: classifyMail(mail) };
    }),
);

/** Parses transaction mail into the transaction it reports; other mail passes through with no notification. */
export const parse: Stage.Stage<Classified, Parsed> = Stage.map('bank.parse', (item: Classified) =>
  Effect.sync((): Parsed => {
    const notification = item.category === 'transaction' ? parseNotification(item.mail) : undefined;
    return notification ? { ...item, notification } : item;
  }),
);

/** Keeps the messages that report a transaction of one of `kinds`. */
export const kinds = (wanted: readonly TransactionKind[]): Stage.Stage<Parsed, Notified> =>
  Stage.map('bank.kinds', ({ notification, ...item }: Parsed) =>
    Effect.succeed(notification && wanted.includes(notification.kind) ? { ...item, notification } : undefined),
  );

/** Keeps bank transfers, in and out; card payments, refunds and cash withdrawals are retail and dropped. */
export const transfersOnly: Stage.Stage<Parsed, Notified> = kinds(TRANSFER_KINDS);

/** Turns a notification into the account and transaction inputs `FinanceOperation.AddTransactions` records. */
export const toTransactionInput: Stage.Stage<Notified, BankTransaction> = Stage.map(
  'bank.toTransactionInput',
  ({ mail, notification }: Notified) =>
    Effect.succeed({ account: toAccountInput(notification), transaction: toTransaction(mail.id, notification) }),
);

/** Groups up to `size` consecutive transactions by account, so each account is recorded in one call. */
export const byAccount = (size = 100): Stage.Stage<BankTransaction, AccountTransactions> =>
  Stage.batch('bank.byAccount', { size }, (items: readonly BankTransaction[]) =>
    Effect.sync(() => {
      const groups = new Map<string, { account: AccountInput; transactions: TransactionInput[] }>();
      for (const { account, transaction } of items) {
        const key = `${account.institution}|${account.number ?? account.name}`;
        const group = groups.get(key) ?? { account, transactions: [] };
        group.transactions.push(transaction);
        groups.set(key, group);
      }
      return [...groups.values()];
    }),
  );
