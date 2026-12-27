//
// Copyright 2026 DXOS.org
//

import * as Script from '@dxos/compute/Script';
import { type Database } from '@dxos/echo';

/** Name of the portfolio the script records into. */
export const BANK_PORTFOLIO = 'Bank';

/**
 * Records the bank transfers in and out reported by the mail in the space into the Bank portfolio; card payments,
 * refunds and cash withdrawals are left out. It reads every message on each run rather than only the new one: each
 * transaction is keyed by its message's Gmail id, so AddTransactions skips what an earlier run recorded.
 *
 * The stages are written in the script so a user edits them in Composer's script editor; plugin-finance's
 * AddTransactions is resolved by its key, since a script cannot import a plugin.
 */
export const BANK_TRANSFERS_SCRIPT = String.raw`import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import * as Operation from '@dxos/compute/Operation';
import { DXN, Database, Filter, Obj, Query, Ref, Scope } from '@dxos/echo';
import { Pipeline, Stage } from '@dxos/pipeline';

// How each bank words a transfer, in English and Polish: the sender, the direction, and where the amount and the
// other party are. Card payments, refunds and cash withdrawals match none of these.
const TRANSFERS = [
  { bank: 'Example Bank', sender: /examplebank\.com/, kind: 'deposit', text: /A deposit of (?<amount>\S+) from (?<party>.+?) was received/ },
  { bank: 'Example Bank', sender: /examplebank\.com/, kind: 'deposit', text: /You received (?<amount>\S+) from (?<party>.+?) via/ },
  { bank: 'Example Bank', sender: /examplebank\.com/, kind: 'transfer', text: /You sent (?<amount>\S+) to (?<party>.+?) from your/ },
  { bank: 'Muster Bank', sender: /musterbank/, kind: 'deposit', text: /Incoming transfer[\s\S]*Amount: (?<amount>.+)[\s\S]*Payer: (?<party>.+)/ },
  { bank: 'Muster Bank', sender: /musterbank/, kind: 'transfer', text: /Outgoing transfer[\s\S]*Amount: (?<amount>.+)[\s\S]*Payee: (?<party>.+)/ },
  { bank: 'Sample Credit Union', sender: /samplecu/, kind: 'deposit', text: /You received (?<amount>.+?) from (?<party>.+?) into/ },
  { bank: 'PKO BP', sender: /pkobp/, kind: 'deposit', text: /Uznanie rachunku[\s\S]*Kwota: (?<amount>.+)[\s\S]*Nadawca: (?<party>.+)/ },
  { bank: 'mBank', sender: /mbank/, kind: 'transfer', text: /Przelew wychodzacy .*?na kwote (?<amount>.+?) do (?<party>.+?)\./ },
  { bank: 'Revolut', sender: /revolut/, kind: 'deposit', text: /You received (?<amount>.+?) from (?<party>.+?)\./ },
  { bank: 'Revolut', sender: /revolut/, kind: 'transfer', text: /You sent (?<amount>.+?) to (?<party>.+?)\./ },
  { bank: 'ING', sender: /ing\.example|ing\.pl/, kind: 'deposit', text: /wpłynął przelew (?<amount>.+?) od (?<party>.+?)\./ },
];

const SYMBOLS = { '$': 'USD', '€': 'EUR', '£': 'GBP', 'zł': 'PLN' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The body as text: the plain part, else the HTML part with table cells joined as 'Label: value'. */
const textOf = (message) => {
  const blocks = message.blocks.filter((block) => block._tag === 'text' && block.text.trim());
  const plain = blocks.find((block) => (block.mimeType ?? 'text/plain') === 'text/plain');
  const html = blocks.find((block) => block.mimeType === 'text/html');
  return plain?.text ?? html?.text
    .replace(/<\/td>\s*<td[^>]*>/g, ': ')
    .replace(/<\/(tr|p|h\d|div)>|<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
};

/** A synced message as the parts the stages read; its id is the Gmail id mail sync keys it by. */
const toMail = (message) => {
  const text = textOf(message);
  return text && {
    id: Obj.getMeta(message).keys[0]?.id ?? message.id,
    sender: message.sender.email ?? '',
    subject: String(message.properties?.subject ?? ''),
    text,
    received: message.created.slice(0, 10),
  };
};

const transferRule = (mail) => TRANSFERS.find((rule) => rule.sender.test(mail.sender) && rule.text.test(mail.text));
const isTransferMail = (mail) => transferRule(mail) !== undefined;

/** '$2,450.00', '+850,00 EUR', '4 500,00 PLN', "1'250.00 CHF": the last '.' or ',' before two digits is the decimal mark. */
const parseAmount = (raw) => {
  const currency = /[A-Z]{3}/.exec(raw)?.[0] ?? SYMBOLS[/[$€£]|zł/.exec(raw)?.[0]];
  const digits = raw.replace(/[^\d.,]/g, '');
  const cents = /[.,]\d{2}$/.test(digits) ? digits.slice(-2) : '00';
  const units = (/[.,]\d{2}$/.test(digits) ? digits.slice(0, -3) : digits).replace(/[.,]/g, '');
  return { value: Number(units + '.' + cents), currency };
};

/** 'Nov 20, 2026', '24.11.2026' or '2026-11-27' as an ISO date. */
const parseDate = (text) => {
  const pad = (value) => String(value).padStart(2, '0');
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  const dotted = /\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/.exec(text);
  const named = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2}), (\d{4})/.exec(text);
  if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
  if (dotted) return dotted[3] + '-' + pad(dotted[2]) + '-' + pad(dotted[1]);
  if (named) return named[3] + '-' + pad(MONTHS.indexOf(named[1]) + 1) + '-' + pad(named[2]);
};

/** The last four digits of the account the mail names: 'ending in 0937', '**** 3000', '...7788'. */
const parseAccountDigits = (text) => /(?:ending in|\*+|\.{2,})\s*(\d{4})\b/.exec(text)?.[1];

/** A transfer mail as the account and transaction AddTransactions records. */
const parseTransfer = (mail) => {
  const { bank, kind, text } = transferRule(mail);
  const { amount, party } = text.exec(mail.text).groups;
  const { value, currency } = parseAmount(amount);
  const digits = parseAccountDigits(mail.text);
  return {
    account: { name: (bank + ' Checking ' + (digits ?? '')).trim(), institution: bank, kind: 'checking', currency, ...(digits ? { number: '•••• ' + digits } : {}) },
    transaction: {
      id: mail.id,
      kind,
      date: parseDate(mail.text) ?? mail.received,
      amount: kind === 'deposit' ? value : -value,
      currency,
      counterparty: party.trim(),
      description: mail.subject,
    },
  };
};

/** The transfers of a batch grouped by account, so each account is recorded in one call. */
const byAccount = (items) => {
  const groups = new Map();
  for (const { account, transaction } of items) {
    const group = groups.get(account.name) ?? { account, transactions: [] };
    group.transactions.push(transaction);
    groups.set(account.name, group);
  }
  return [...groups.values()];
};

const ImportBankTransfers = Operation.make({
  meta: { key: DXN.make('com.example.operation.importBankTransfers'), name: 'Import bank transfers' },
  input: Schema.Any,
  output: Schema.Struct({ messages: Schema.Number, transfers: Schema.Number, added: Schema.Number }),
  services: [Database.Service],
});

export default ImportBankTransfers.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      // plugin-finance's operation, found by its key among the operations this space can run.
      const AddTransactions = yield* Database.resolve('dxn:org.dxos.operation.finance.addTransactions');
      const spaceId = yield* Database.spaceId;
      const portfolios = yield* Database.query(Filter.type(DXN.make('org.dxos.type.finance.portfolio'))).run;
      const portfolio = portfolios.find((portfolio) => portfolio.name === '${BANK_PORTFOLIO}');

      // Mail lives in mailbox feeds, so the query reads the space and every feed in it.
      const messages = yield* Database.query(
        Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(Scope.space({ includeAllFeeds: true })),
      ).run;

      let transfers = 0;
      let added = 0;
      yield* Stream.fromIterable(messages).pipe(
        Stage.map('mail', (message) => Effect.succeed(toMail(message))),
        Stage.filter('transfers', isTransferMail),
        Stage.map('parse', (mail) => Effect.succeed(parseTransfer(mail))),
        Stage.batch('byAccount', { size: 100 }, (items) => Effect.succeed(byAccount(items))),
        Pipeline.run({
          sink: ({ account, transactions }) =>
            Operation.invoke(
              AddTransactions,
              { ...(portfolio ? { portfolio: Ref.make(portfolio) } : {}), account, transactions },
              { spaceId },
            ).pipe(
              Effect.map((result) => {
                transfers += transactions.length;
                added += result.added;
                console.log(account.name + ': ' + transactions.length + ' transfers, ' + result.added + ' new');
              }),
            ),
        }),
      );

      console.log('read', messages.length, 'messages; recorded', added, 'of', transfers, 'transfers');
      return { messages: messages.length, transfers, added };
    }),
  ),
);
`;

/** Adds the script; the viewer, or the assistant, automates it with `ScriptSkill.AutomateScript`. */
export const seedBankTransfers = async (db: Database.Database): Promise<Script.Script> => {
  const script = db.add(Script.make({ name: 'Import bank transfers', source: BANK_TRANSFERS_SCRIPT }));
  await db.flush({ indexes: true });
  return script;
};
