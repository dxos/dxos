//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { BitcoinOperationHandlerSet } from '#operations';
import { Bitcoin, BitcoinOperation } from '#types';

import { BTC_SYMBOL } from '../constants.ts';
import { balanceOf } from '../services/index.ts';
import { GENESIS, HAL, SWEEP_TXID, SWEPT_TO, addressFixture, transactionsFixture } from '../testing/fixtures.ts';
import { type ChainSnapshot, recordSnapshot } from './ledger.ts';

/** plugin-finance's handler finds an instrument by any of its keys; this stand-in does the same. */
const materializeInstrument = FinanceOperation.MaterializeInstrument.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ key, extraKeys = [], ...fields }) {
      const keys = [key, ...extraKeys];
      const [existing] = yield* Database.query(Query.select(Filter.foreignKeys(Finance.Instrument, keys))).run;
      if (existing) {
        return { instrument: Ref.make(existing), created: false };
      }
      const instrument = yield* Database.add(
        Finance.makeInstrument({ keys, ...fields, name: fields.name ?? fields.symbol }),
      );
      return { instrument: Ref.make(instrument), created: true };
    }),
  ),
);

const TestLayer = AssistantTestLayer({
  operationHandlers: [BitcoinOperationHandlerSet, OperationHandlerSet.make(materializeInstrument)],
  types: [
    Feed.Feed,
    Bitcoin.RawTransaction,
    Finance.Portfolio,
    Finance.Account,
    Finance.Instrument,
    Finance.Lot,
    Finance.Transaction,
    Trigger.Trigger,
    Operation.PersistentOperation,
  ],
  credentials: [],
  disableLlmMemoization: true,
});

/** What syncing these addresses reads from the recorded chain, as a first sync (nothing stored yet) sees it. */
const recordedSnapshot = (addresses: readonly string[]): ChainSnapshot => ({
  balance: addresses.reduce((total, address) => total + balanceOf(addressFixture(address)), 0),
  addresses,
  transactions: addresses.flatMap((address) =>
    address === GENESIS ? [] : transactionsFixture(address).map((transaction) => ({ address, transaction })),
  ),
});

const addPortfolio = () => Database.add(Finance.makePortfolio({ name: 'Crypto', baseCurrency: 'USD' }));

const addAccount = Effect.fn(function* (portfolio: Finance.Portfolio, addresses: string[], name?: string) {
  const { account } = yield* Operation.invoke(BitcoinOperation.AddAccount, {
    portfolio: Ref.make(portfolio),
    addresses,
    name,
  });
  return yield* Database.load(account);
});

const transactionsOf = Effect.fn(function* (portfolio: Finance.Portfolio) {
  return yield* Ledger.items(portfolio, Finance.Transaction);
});

describe('AddAccount', () => {
  it.effect(
    'adds a watch-only crypto account under the portfolio, once, with a daily sync',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* addAccount(portfolio, [` ${SWEPT_TO.toUpperCase()} `, HAL], 'Hal');
        expect(account).toMatchObject({ name: 'Hal', kind: 'crypto', chain: 'bitcoin', addresses: [SWEPT_TO, HAL] });
        expect(Bitcoin.isAccount(account)).toBe(true);
        expect(Obj.getParent(account)?.id).toBe(portfolio.id);

        const again = yield* Operation.invoke(BitcoinOperation.AddAccount, {
          portfolio: Ref.make(portfolio),
          addresses: [HAL, SWEPT_TO],
        });
        expect(again.created).toBe(false);
        expect(Ledger.targetId(again.account)).toBe(account.id);

        const triggers = yield* Database.query(Filter.type(Trigger.Trigger)).run;
        expect(triggers).toHaveLength(1);
        expect(Obj.getParent(triggers[0])?.id).toBe(portfolio.id);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "takes a wallet's extended public key, and schedules the sync of an account made without one",
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const zpub =
          'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
        // Made by hand, as an import would: the right chain and key, but no trigger.
        const made = yield* Database.add(
          Finance.makeAccount({
            [Obj.Parent]: portfolio,
            name: 'Ledger',
            institution: 'Bitcoin',
            kind: 'crypto',
            chain: 'bitcoin',
            addresses: [zpub],
          }),
        );
        expect(yield* Database.query(Filter.type(Trigger.Trigger)).run).toHaveLength(0);

        const added = yield* Operation.invoke(BitcoinOperation.AddAccount, {
          portfolio: Ref.make(portfolio),
          addresses: [zpub],
        });
        expect(added.created).toBe(false);
        expect(Ledger.targetId(added.account)).toBe(made.id);
        expect(yield* Database.query(Filter.type(Trigger.Trigger)).run).toHaveLength(1);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'refuses what is not a Bitcoin address',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const exit = yield* Operation.invoke(BitcoinOperation.AddAccount, {
          portfolio: Ref.make(portfolio),
          addresses: [HAL, '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'],
        }).pipe(Effect.exit);
        expect(Exit.isFailure(exit) ? Cause.pretty(exit.cause) : '').toMatch(/Not a Bitcoin address: 0xd8dA/);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('materializeAccount', () => {
  it.effect(
    'reads a transaction as its own when it was stored for an address the account does not list',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        // An extended key's derived addresses are never listed on the account; HAL here stands for one of them.
        const account = yield* Database.add(
          Finance.makeAccount({
            [Obj.Parent]: portfolio,
            name: 'Ledger',
            institution: 'Bitcoin',
            kind: 'crypto',
            chain: 'bitcoin',
            addresses: [
              'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs',
            ],
          }),
        );
        yield* recordSnapshot(account, recordedSnapshot([HAL]));
        const listed = yield* Database.add(
          Finance.makeAccount({
            [Obj.Parent]: portfolio,
            name: 'Hal',
            institution: 'Bitcoin',
            kind: 'crypto',
            chain: 'bitcoin',
            addresses: [HAL],
          }),
        );
        yield* recordSnapshot(listed, recordedSnapshot([HAL]));
        const quantities = (rows: readonly Finance.Transaction[]) =>
          rows.map((row) => row.quantity ?? 0).sort((left, right) => left - right);
        const derived = yield* Ledger.items(account, Finance.Transaction);
        expect(derived.length).toBeGreaterThan(0);
        expect(quantities(derived)).toEqual(quantities(yield* Ledger.items(listed, Finance.Transaction)));
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('materializeAccount with a shared transaction', () => {
  it.effect(
    'reads a send to another derived address as a transfer within the account',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const sweep = transactionsFixture(HAL).find((transaction) => transaction.txid === SWEEP_TXID);
        expect(sweep).toBeDefined();
        if (!sweep) {
          return;
        }
        // The sweep is read for HAL and again for SWEPT_TO; storage keeps one copy, recorded for HAL.
        const snapshot: ChainSnapshot = {
          balance: 0,
          addresses: [HAL, SWEPT_TO],
          transactions: [
            { address: HAL, transaction: sweep },
            { address: SWEPT_TO, transaction: sweep },
          ],
        };
        const makeAccount = (name: string, addresses: string[]) =>
          Database.add(
            Finance.makeAccount({
              [Obj.Parent]: portfolio,
              name,
              institution: 'Bitcoin',
              kind: 'crypto',
              chain: 'bitcoin',
              addresses,
            }),
          );
        const derived = yield* makeAccount('Ledger', [
          'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs',
        ]);
        const listed = yield* makeAccount('Listed', [HAL, SWEPT_TO]);
        yield* recordSnapshot(derived, snapshot);
        yield* recordSnapshot(listed, snapshot);
        const quantities = (rows: readonly Finance.Transaction[]) =>
          rows.map((row) => `${row.kind} ${row.quantity ?? 0}`).sort();
        expect(quantities(yield* Ledger.items(derived, Finance.Transaction))).toEqual(
          quantities(yield* Ledger.items(listed, Finance.Transaction)),
        );
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('recordSnapshot', () => {
  it.effect(
    "records the account's receives, sends and fees once, however often it syncs",
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* addAccount(portfolio, [HAL]);

        const first = yield* recordSnapshot(account, recordedSnapshot([HAL]));
        expect(first).toEqual({ fetched: 61, transactions: 55 + 6 + 5, quantity: 0 });

        const transactions = yield* transactionsOf(portfolio);
        expect(transactions).toHaveLength(66);
        const sweep = transactions.filter((transaction) => transaction.description?.startsWith('Sent 0.00041987'));
        expect(sweep).toHaveLength(1);
        expect(sweep[0]).toMatchObject({ kind: 'withdrawal', amount: 0, quantity: -0.00041987, symbol: BTC_SYMBOL });
        expect(transactions.every((transaction) => transaction.account?.target?.id === account.id)).toBe(true);

        // A rerun over the same chain data, and one over an overlap, add nothing.
        expect(yield* recordSnapshot(account, recordedSnapshot([HAL]))).toEqual({
          fetched: 0,
          transactions: 0,
          quantity: 0,
        });
        expect(yield* transactionsOf(portfolio)).toHaveLength(66);

        const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
        expect(instruments).toHaveLength(1);
        expect(instruments[0]).toMatchObject({ symbol: BTC_SYMBOL, assetClass: 'crypto', currency: 'USD' });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a transfer between two addresses of one account records only its fee',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* addAccount(portfolio, [HAL, SWEPT_TO]);
        yield* recordSnapshot(account, recordedSnapshot([HAL, SWEPT_TO]));

        const sweep = (yield* transactionsOf(portfolio)).filter((transaction) =>
          Obj.getMeta(transaction).keys.some((key) => key.id.includes(SWEEP_TXID)),
        );
        expect(sweep.map((transaction) => [transaction.kind, transaction.quantity])).toEqual([['fee', -0.00000697]]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a payment between two accounts of one portfolio is recorded on both sides',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const hal = yield* addAccount(portfolio, [HAL]);
        const sweptTo = yield* addAccount(portfolio, [SWEPT_TO]);
        yield* recordSnapshot(hal, recordedSnapshot([HAL]));
        yield* recordSnapshot(sweptTo, recordedSnapshot([SWEPT_TO]));

        const sweep = (yield* transactionsOf(portfolio)).filter((transaction) =>
          Obj.getMeta(transaction).keys.some((key) => key.id.includes(SWEEP_TXID)),
        );
        expect(sweep.map((transaction) => [transaction.kind, transaction.quantity]).sort()).toEqual([
          ['deposit', 0.00041987],
          ['fee', -0.00000697],
          ['withdrawal', -0.00041987],
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the chain balance is one open lot, updated in place and removed when spent',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* addAccount(portfolio, [GENESIS], 'Genesis');

        yield* recordSnapshot(account, recordedSnapshot([GENESIS]));
        yield* recordSnapshot(account, recordedSnapshot([GENESIS]));
        const lots = yield* Ledger.lotsOf(portfolio);
        expect(lots).toHaveLength(1);
        expect(lots[0]).toMatchObject({ symbol: BTC_SYMBOL, quantity: 57.74016643, currency: 'USD' });
        expect(lots[0].account?.target?.id).toBe(account.id);
        expect(lots[0].sold).toBeUndefined();

        yield* recordSnapshot(account, { balance: 0, addresses: [GENESIS], transactions: [] });
        expect(yield* Ledger.lotsOf(portfolio)).toHaveLength(0);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
