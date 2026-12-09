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

import { EthereumOperationHandlerSet } from '#operations';
import { Ethereum, EthereumOperation } from '#types';

import { ETH_DECIMALS } from '../constants.ts';
import { toUnits } from '../services/index.ts';
import {
  FORWARDED_TO,
  FORWARDER,
  TRADER,
  TRADER_SEND,
  TRADER_SENT_TO,
  balanceFixture,
  eventsFixture,
} from '../testing/fixtures.ts';
import { type ChainSnapshot, recordSnapshot } from './ledger.ts';
import { ledgerRowsOf, lotsOf } from './store.ts';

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
  operationHandlers: [EthereumOperationHandlerSet, OperationHandlerSet.make(materializeInstrument)],
  types: [
    Feed.Feed,
    Ethereum.RawEvent,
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
const recordedSnapshot = (addresses: readonly string[], recorded: readonly string[] = addresses): ChainSnapshot => ({
  wei: addresses.reduce((total, address) => total + (recorded.includes(address) ? balanceFixture(address) : 0n), 0n),
  events: recorded.flatMap((address) => eventsFixture(address).map((event) => ({ address, event }))),
});

const addPortfolio = () => Database.add(Finance.makePortfolio({ name: 'Crypto', baseCurrency: 'USD' }));

const addAccount = Effect.fn(function* (portfolio: Finance.Portfolio, addresses: string[], name?: string) {
  const { account } = yield* Operation.invoke(EthereumOperation.AddAccount, {
    portfolio: Ref.make(portfolio),
    addresses,
    name,
  });
  return yield* Database.load(account);
});

const keyed = (transaction: Finance.Transaction, text: string) =>
  Obj.getMeta(transaction).keys.some((key) => key.id.includes(text));

describe('AddAccount', () => {
  it.effect(
    'adds a watch-only crypto account under the portfolio, once, with a daily sync',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* addAccount(
          portfolio,
          [` ${FORWARDER.toUpperCase().replace('0X', '0x')} `, TRADER],
          'Hot',
        );
        expect(account).toMatchObject({
          name: 'Hot',
          kind: 'crypto',
          chain: 'ethereum',
          addresses: [FORWARDER, TRADER],
        });
        expect(Ethereum.isAccount(account)).toBe(true);
        expect(Obj.getParent(account)?.id).toBe(portfolio.id);

        const again = yield* Operation.invoke(EthereumOperation.AddAccount, {
          portfolio: Ref.make(portfolio),
          addresses: [TRADER, FORWARDER],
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
    'two accounts of one name but other addresses stay apart',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const first = yield* addAccount(portfolio, [FORWARDER]);
        const second = yield* addAccount(portfolio, [TRADER]);
        expect(first.name).toBe(second.name);
        expect(first.id).not.toBe(second.id);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'refuses what is not an Ethereum address',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const exit = yield* Operation.invoke(EthereumOperation.AddAccount, {
          portfolio: Ref.make(portfolio),
          addresses: [FORWARDER, 'vitalik.eth'],
        }).pipe(Effect.exit);
        expect(Exit.isFailure(exit) ? Cause.pretty(exit.cause) : '').toMatch(/Not an Ethereum address: vitalik\.eth/);
        expect(yield* Database.query(Filter.type(Finance.Account)).run).toHaveLength(0);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('recordSnapshot', () => {
  it.effect(
    'records the history of an account whose stored address is checksummed (mixed case), as an import leaves it',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* Database.add(
          Finance.makeAccount({
            [Obj.Parent]: portfolio,
            name: 'Imported',
            institution: 'Ethereum',
            kind: 'crypto',
            chain: 'ethereum',
            addresses: [`0x${FORWARDER.slice(2).toUpperCase()}`],
          }),
        );
        expect(yield* recordSnapshot(account, recordedSnapshot([FORWARDER]))).toMatchObject({
          fetched: 37,
          transactions: 37,
        });
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "records the account's receives, sends and fees once, however often it syncs",
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* addAccount(portfolio, [FORWARDER]);

        const first = yield* recordSnapshot(account, recordedSnapshot([FORWARDER]));
        // 14 transactions, 3 internal transfers and 20 token transfers; 5 + 3 ether and 11 USDC receives, 9 USDC
        // sends and their 9 fees.
        expect(first).toMatchObject({ fetched: 37, transactions: 37 });

        const transactions = yield* ledgerRowsOf(portfolio);
        expect(transactions).toHaveLength(37);
        expect(transactions.every((transaction) => transaction.amount === 0 && transaction.currency === 'USD')).toBe(
          true,
        );
        expect(transactions.every((transaction) => transaction.account?.target?.id === account.id)).toBe(true);
        const kinds = (symbol: string) =>
          transactions.filter((transaction) => transaction.symbol === symbol).map((transaction) => transaction.kind);
        expect(kinds('USDC').sort()).toEqual([...Array(11).fill('deposit'), ...Array(9).fill('withdrawal')]);
        expect(kinds('ETH').sort()).toEqual([...Array(8).fill('deposit'), ...Array(9).fill('fee')]);

        // A rerun over the same chain data adds nothing.
        expect(yield* recordSnapshot(account, recordedSnapshot([FORWARDER]))).toMatchObject({
          fetched: 0,
          transactions: 0,
        });
        expect(yield* ledgerRowsOf(portfolio)).toHaveLength(37);

        const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
        expect(instruments.map((instrument) => [instrument.symbol, instrument.assetClass]).sort()).toEqual([
          ['ETH', 'crypto'],
          ['USDC', 'crypto'],
        ]);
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
        const account = yield* addAccount(portfolio, [TRADER, TRADER_SENT_TO]);
        // Only the trader's history is recorded: the other address is an exchange's, too long for a fixture.
        yield* recordSnapshot(account, recordedSnapshot([TRADER, TRADER_SENT_TO], [TRADER]));

        const send = (yield* ledgerRowsOf(portfolio)).filter((transaction) => keyed(transaction, TRADER_SEND));
        expect(send.map((transaction) => transaction.kind)).toEqual(['fee']);
        expect(send[0].quantity).toBeLessThan(0);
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
        const forwarder = yield* addAccount(portfolio, [FORWARDER]);
        const forwardedTo = yield* addAccount(portfolio, [FORWARDED_TO]);
        yield* recordSnapshot(forwarder, recordedSnapshot([FORWARDER]));
        // The receiving side materializes from its own copy of the forwarder's events.
        yield* recordSnapshot(forwardedTo, {
          wei: 0n,
          events: eventsFixture(FORWARDER).map((event) => ({ address: FORWARDED_TO, event })),
        });

        const rows = yield* ledgerRowsOf(portfolio);
        const usdcOf = (account: Finance.Account, kind: string) =>
          rows
            .filter((row) => row.account?.target?.id === account.id && row.symbol === 'USDC' && row.kind === kind)
            .reduce((total, row) => total + (row.quantity ?? 0), 0);
        expect(usdcOf(forwardedTo, 'deposit')).toBeGreaterThan(0);
        expect(usdcOf(forwardedTo, 'deposit')).toBeCloseTo(-usdcOf(forwarder, 'withdrawal'), 6);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'each holding is one open lot, updated in place and removed when gone',
    Effect.fnUntraced(
      function* ({ expect }) {
        const portfolio = yield* addPortfolio();
        const account = yield* addAccount(portfolio, [FORWARDER]);
        yield* recordSnapshot(account, recordedSnapshot([FORWARDER]));
        yield* recordSnapshot(account, recordedSnapshot([FORWARDER]));

        const ether = toUnits(balanceFixture(FORWARDER), ETH_DECIMALS);
        const lots = yield* lotsOf(portfolio);
        expect(lots.map((lot) => [lot.symbol, lot.quantity]).sort()).toEqual(
          [...(ether > 0 ? [['ETH', ether]] : []), ['USDC', 23.559635]].sort(),
        );
        expect(lots.every((lot) => lot.account?.target?.id === account.id && lot.currency === 'USD')).toBe(true);

        // The explorer's ether balance is authoritative: at zero, the ether lot goes and the token lot stays.
        yield* recordSnapshot(account, { wei: 0n, events: [] });
        expect((yield* lotsOf(portfolio)).map((lot) => lot.symbol)).toEqual(['USDC']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
