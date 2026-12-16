//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { Bitcoin } from '#types';

import { BITCOIN_CHAIN, BTC_QUOTE_CURRENCY, BTC_SYMBOL, CRYPTO_KEY_SOURCE } from '../constants.ts';
import { type Movement, movementsOf, toBtc } from '../services/index.ts';

/** What one account's sync recorded. */
export type AccountSync = {
  readonly fetched: number;
  readonly transactions: number;
  /** Confirmed balance, in BTC. */
  readonly quantity: number;
};

/** The chain data one sync of an account read: its addresses' confirmed balances and their transactions not stored yet. */
export type ChainSnapshot = {
  /** Sum of the addresses' confirmed balances, in satoshis. */
  readonly balance: number;
  /** Every address the sync read, an extended key's used addresses included. */
  readonly addresses: readonly string[];
  /** New transactions, each with the address whose history listed it. */
  readonly transactions: readonly { readonly address: string; readonly transaction: Bitcoin.EsploraTransaction }[];
};

/** The portfolio's Bitcoin accounts: its `crypto` child accounts on chain `bitcoin`. */
export const accountsOf = (portfolio: Finance.Portfolio) =>
  Ledger.accountsOf(portfolio).pipe(Effect.map((accounts) => accounts.filter(Bitcoin.isAccount)));

/** The txids each address has stored, so its next sync stops at the newest of them. */
export const storedByAddress = (raws: readonly Bitcoin.RawTransaction[]): Map<string, Set<string>> => {
  const stored = new Map<string, Set<string>>();
  for (const raw of raws) {
    stored.set(raw.address, (stored.get(raw.address) ?? new Set()).add(raw.txid));
  }
  return stored;
};

/**
 * Stores an account's new chain transactions in the account's feed, then records the account's ledger from every
 * stored transaction it takes part in, and its balance as one open lot. Deduplicated by txid, so a rerun adds nothing.
 */
export const recordSnapshot = Effect.fn('recordSnapshot')(
  function* (account: Finance.Account, snapshot: ChainSnapshot) {
    const fetched = yield* Ledger.appendNew(
      account,
      Bitcoin.RawTransaction,
      snapshot.transactions.map(({ address, transaction }) => makeRawTransaction(address, transaction)),
    );
    const transactions = yield* materializeAccount(account, snapshot.addresses);
    const quantity = toBtc(snapshot.balance);
    yield* recordBalance(account, quantity);
    return { fetched, transactions, quantity } satisfies AccountSync;
  },
  Effect.provideService(Database.Origin, 'system'),
);

/** A chain transaction as stored in its account's feed, keyed by its txid. */
export const makeRawTransaction = (address: string, transaction: Bitcoin.EsploraTransaction): Bitcoin.RawTransaction =>
  Obj.make(Bitcoin.RawTransaction, {
    [Obj.Meta]: { keys: [{ source: BITCOIN_CHAIN, id: transaction.txid }] },
    txid: transaction.txid,
    address,
    json: JSON.stringify(transaction),
    blockHeight: transaction.status.block_height ?? 0,
    blockTime: transaction.status.block_time ?? 0,
  });

const decodeTransaction = Schema.decodeUnknownSync(Schema.fromJsonString(Bitcoin.EsploraTransaction));

/**
 * Records the ledger rows of every stored transaction the account takes part in, from its addresses' perspective:
 * receives, sends and the fees it paid, in BTC on the bitcoin instrument. A row carries no cash (`amount` 0), since
 * bitcoin is a holding valued by its price, not money in the portfolio's currency. Returns how many rows were new.
 */
export const materializeAccount = Effect.fn('materializeAccount')(function* (
  account: Finance.Account,
  read: readonly string[],
) {
  const raws = yield* Ledger.items(account, Bitcoin.RawTransaction);
  // An extended key's addresses are not listed on the account, and a transaction stored once by txid names only the
  // first address it was read for, so the addresses the sync read count too: a send's change address would else be
  // taken for a recipient.
  const own = new Set([...(account.addresses ?? []), ...read, ...raws.map((raw) => raw.address)]);
  const movements = raws.flatMap((raw) => movementsOf(decodeTransaction(raw.json), own));
  if (movements.length === 0) {
    return 0;
  }
  const instrument = yield* bitcoinInstrument;
  const accountRef = Ref.make(account);
  return yield* Ledger.appendTransactions(
    account,
    movements.map((movement) =>
      Finance.makeTransaction({
        key: { source: BITCOIN_CHAIN, id: transactionKey(account, movement) },
        kind: movement.kind,
        date: movement.date,
        amount: 0,
        currency: BTC_QUOTE_CURRENCY,
        account: accountRef,
        instrument,
        symbol: BTC_SYMBOL,
        quantity: movement.quantity,
        counterparty: movement.counterparty,
        description: describe(movement),
      }),
    ),
  );
});

/** Scoped to the account, so a row keeps its identity whichever portfolio the account is moved to. */
const transactionKey = (account: Finance.Account, movement: Movement): string =>
  movement.kind === 'fee' ? `${account.id}/${movement.txid}/fee` : `${account.id}/${movement.txid}`;

const describe = (movement: Movement): string => {
  const amount = `${Math.abs(movement.quantity)} BTC`;
  switch (movement.kind) {
    case 'deposit':
      return `Received ${amount}`;
    case 'withdrawal':
      return `Sent ${amount}`;
    case 'fee':
      return `Network fee ${amount}`;
  }
};

/** The bitcoin instrument, keyed by asset rather than by ticker, since an exchange-traded `BTC` fund shares the ticker. */
const bitcoinInstrument = Operation.invoke(FinanceOperation.MaterializeInstrument, {
  key: { source: CRYPTO_KEY_SOURCE, id: BTC_SYMBOL },
  name: 'Bitcoin',
  symbol: BTC_SYMBOL,
  assetClass: 'crypto',
  currency: BTC_QUOTE_CURRENCY,
}).pipe(Effect.map(({ instrument }) => instrument));

/** The lot holding an account's balance: one open lot per account, updated in place and removed when empty. */
const balanceKey = (account: Finance.Account): string => `balance/${account.id}`;

/** Records the account's chain-reported balance as its one open lot; the price cache values it. */
export const recordBalance = Effect.fn('recordBalance')(function* (account: Finance.Account, quantity: number) {
  const id = balanceKey(account);
  const lots = yield* Ledger.lotsOf(account);
  const existing = lots.find((lot) =>
    Obj.getMeta(lot).keys.some((key) => key.source === BITCOIN_CHAIN && key.id === id),
  );
  if (quantity === 0) {
    if (existing) {
      yield* Database.remove(existing);
    }
    return;
  }
  const instrument = yield* bitcoinInstrument;
  if (existing) {
    Obj.update(existing, (existing) => {
      existing.quantity = quantity;
      existing.instrument = instrument;
    });
    return;
  }
  yield* Database.add(
    Obj.make(Finance.Lot, {
      [Obj.Meta]: { keys: [{ source: BITCOIN_CHAIN, id }] },
      [Obj.Parent]: account,
      account: Ref.make(account),
      instrument,
      symbol: BTC_SYMBOL,
      quantity,
      currency: BTC_QUOTE_CURRENCY,
    }),
  );
});
