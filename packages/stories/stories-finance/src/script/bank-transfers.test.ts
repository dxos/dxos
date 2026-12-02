//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { transform } from 'esbuild-wasm';
import { expect } from 'vitest';

import {
  ProcessManager,
  ProcessOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import * as Echo from '@dxos/echo';
import { Database, Feed, Filter, Obj, Ref, URI } from '@dxos/echo';
import * as PipelineModule from '@dxos/pipeline';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';
import * as Ledger from '@dxos/plugin-finance/Ledger';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Message } from '@dxos/types';

import { classify } from '../bank-notifications/classify.ts';
import { bankMessages } from '../bank-notifications/inbox.ts';
import { toMailText } from '../bank-notifications/mail.ts';
import { parseNotification } from '../bank-notifications/parse.ts';
import { TRANSFER_KINDS } from '../bank-notifications/types.ts';
import { BANK_PORTFOLIO, BANK_TRANSFERS_SCRIPT } from './bank-transfers.ts';

/**
 * `@dxos/echo` as plugin-script's module runner binds it (its own test covers that binding): `Database.resolve` finds
 * an operation by key in the handlers the run can reach before it asks the database.
 */
const echo = {
  ...Echo,
  Database: {
    ...Database,
    resolve: (key: string) =>
      Effect.promise(() => handlers.getHandlerFor(key)).pipe(
        Effect.flatMap((operation): Effect.Effect<unknown, never, Database.Service> =>
          operation ? Effect.succeed(operation) : Database.resolve(URI.make(key)),
        ),
      ),
  },
};

/** The modules the script imports, bound to this process's own instances as plugin-script's runtime binds them. */
const MODULES: Record<string, unknown> = {
  'effect/Effect': Effect,
  'effect/Schema': Schema,
  'effect/Stream': Stream,
  '@dxos/compute/Operation': Operation,
  '@dxos/echo': echo,
  '@dxos/pipeline': PipelineModule,
};

/** Transpiles the script to CommonJS and evaluates it, answering its default export. */
const loadScript = async () => {
  const { code } = await transform(BANK_TRANSFERS_SCRIPT, { loader: 'ts', format: 'cjs', target: 'es2022' });
  const module: { exports: Record<string, unknown> } = { exports: {} };
  const require = (specifier: string) => {
    if (!(specifier in MODULES)) {
      throw new Error(`The script imports '${specifier}', which the test does not bind.`);
    }
    return MODULES[specifier];
  };
  // oxlint-disable-next-line typescript/no-implied-eval -- evaluating the compiled script is what plugin-script's runtime does.
  new Function('require', 'module', 'exports', 'console', code)(require, module, module.exports, { log: () => {} });
  const exported = module.exports.default;
  if (!Operation.isOperationWithHandler(exported)) {
    throw new Error('The script does not export an operation with its handler.');
  }
  return exported;
};

const script = await loadScript();

/** What AddTransactions received, as the process handed it to the handler. */
const received: unknown[] = [];

/** plugin-finance's AddTransactions, registered under its real key, recording through the same Ledger helpers. */
const addTransactions = FinanceOperation.AddTransactions.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* (input) {
      received.push(input);
      const portfolio = input.portfolio ? yield* Database.load(input.portfolio) : undefined;
      const feed = portfolio ? yield* Database.load(portfolio.feed) : undefined;
      const account = input.account ? yield* Ledger.findOrCreateAccount(input.account, portfolio) : undefined;
      const added = yield* Ledger.appendTransactions(
        feed,
        input.transactions.map(({ id, ...fields }) =>
          Finance.makeTransaction({
            ...fields,
            ...(account ? { account: Ref.make(account) } : {}),
            ...(id ? { key: { source: 'test', id } } : {}),
          }),
        ),
      );
      return { added, skipped: input.transactions.length - added };
    }),
  ),
);

const handlers = OperationHandlerSet.make(addTransactions, script);

const TYPES = [
  Feed.Feed,
  Mailbox.Mailbox,
  Message.Message,
  Finance.Portfolio,
  Finance.Account,
  Finance.Transaction,
  Finance.Instrument,
];

const testLayer = ProcessOperationInvoker.layer.pipe(
  Layer.provideMerge(UnifiedProcessManager.layer),
  Layer.provideMerge(
    ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
  ),
  Layer.provideMerge(RemoteProcessManager.layerNoop),
  Layer.provideMerge(RemoteTraceMonitor.layerNoop),
  Layer.provide(ServiceBroker.layerRequirements(Database.Service)),
  Layer.provide(KeyValueStore.layerMemory),
  Layer.provideMerge(OperationHandlerSet.provide(handlers)),
  Layer.provideMerge(Registry.layer),
  Layer.provide(Trace.layerNoop),
  Layer.provideMerge(TestDatabaseLayer({ types: TYPES })),
);

/** The transfers the CLI's classifier and parser read from the same mail, as AddTransactions receives them. */
const expectedTransfers = () =>
  bankMessages().flatMap((message) => {
    const mail = toMailText(message);
    const notification = mail && classify(mail) === 'transaction' ? parseNotification(mail) : undefined;
    return mail && notification && TRANSFER_KINDS.includes(notification.kind)
      ? [
          {
            id: mail.id,
            kind: notification.kind,
            date: notification.date.slice(0, 10),
            amount: notification.amount,
            currency: notification.currency,
            counterparty: notification.counterparty,
          },
        ]
      : [];
  });

describe('BANK_TRANSFERS_SCRIPT', () => {
  it.effect(
    'records only the bank transfers in the mailbox into the Bank portfolio, once',
    Effect.fnUntraced(function* () {
      const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
      const mailFeed = yield* Database.load(mailbox.feed);
      yield* Feed.append(mailFeed, bankMessages());
      const portfolio = yield* Database.add(Finance.makePortfolio({ name: BANK_PORTFOLIO }));
      yield* Database.flush();

      const first = yield* Operation.invoke(script, {});
      expect(first.messages).toBe(bankMessages().length);
      expect(first.transfers).toBe(9);
      expect(first.added).toBe(first.transfers);

      const feed = yield* Database.load(portfolio.feed);
      const transactions = yield* Ledger.items(feed, Finance.Transaction);
      expect(transactions).toHaveLength(first.transfers);
      expect(new Set(transactions.map(({ kind }) => kind))).toEqual(new Set(['deposit', 'transfer']));
      // What the script sent is a valid AddTransactions input, by plugin-finance's own schema.
      const inputs = received.filter(Schema.is(FinanceOperation.AddTransactions.input));
      expect(inputs).toHaveLength(received.length);
      expect(inputs.every(({ portfolio }) => portfolio !== undefined)).toBe(true);
      const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
      expect(accounts.length).toBe(received.length);

      // The script's inline stages read the same transfers as the CLI's full parser, keyed by the Gmail id.
      const sent = inputs.flatMap(({ transactions }) =>
        transactions.map(({ id, kind, date, amount, currency, counterparty }) => ({
          id,
          kind,
          date,
          amount,
          currency,
          counterparty,
        })),
      );
      const byId = (left: { id?: string }, right: { id?: string }) => String(left.id).localeCompare(String(right.id));
      expect(sent.sort(byId)).toEqual(expectedTransfers().sort(byId));

      // A second run finds every transfer recorded.
      const second = yield* Operation.invoke(script, {});
      expect(second.added).toBe(0);
      expect(yield* Ledger.items(feed, Finance.Transaction)).toHaveLength(first.transfers);
      expect(Obj.instanceOf(Finance.Portfolio, portfolio)).toBe(true);
    }, Effect.provide(testLayer)),
  );
});
