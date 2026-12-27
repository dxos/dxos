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

import { Ethereum } from '#types';

import { CRYPTO_KEY_SOURCE, ETH_DECIMALS, ETHEREUM_CHAIN, QUOTE_CURRENCY } from '../constants.ts';
import { type Asset, type ChainEvent, ETHER, type Movement, movementsOf, toUnits } from '../services/index.ts';
import { addLot, appendLedgerRows, appendRawEvents, lotsByKey, rawEventsOf } from './store.ts';

/** What one account's sync recorded. */
export type AccountSync = {
  readonly fetched: number;
  readonly transactions: number;
  /** Every non-zero holding after the sync, in each asset's own units. */
  readonly holdings: readonly Holding[];
};

/** An amount of one asset an account holds. */
export type Holding = { readonly asset: Asset; readonly quantity: number };

/** The chain data one sync of an account read: its addresses' ether balance and their events not stored yet. */
export type ChainSnapshot = {
  /** Sum of the addresses' ether balances, in wei. */
  readonly wei: bigint;
  /** New events, each with the address whose history listed it. */
  readonly events: readonly { readonly address: string; readonly event: ChainEvent }[];
};

/** The portfolio's Ethereum accounts: its `crypto` child accounts on chain `ethereum`. */
export const accountsOf = (portfolio: Finance.Portfolio) =>
  Ledger.accountsOf(portfolio).pipe(Effect.map((accounts) => accounts.filter(Ethereum.isAccount)));

/** The newest block stored per address and list, so the next sync of that list starts there. */
export const startBlocks = (raws: readonly Ethereum.RawEvent[]): Map<string, number> => {
  const blocks = new Map<string, number>();
  for (const raw of raws) {
    const id = listId(raw.address, raw.kind);
    blocks.set(id, Math.max(blocks.get(id) ?? 0, raw.blockNumber));
  }
  return blocks;
};

/** Identifies one address's list of one kind. */
export const listId = (address: string, kind: Ethereum.EventKind): string => `${address}|${kind}`;

/**
 * Stores an account's new chain events, then records the account's ledger from every event it stored, and its holdings
 * as open lots. Deduplicated by event key, so a rerun adds nothing.
 */
export const recordSnapshot = Effect.fn('recordSnapshot')(
  function* (account: Finance.Account, snapshot: ChainSnapshot) {
    const fetched = yield* appendRawEvents(
      account,
      snapshot.events.map(({ address, event }) => makeRawEvent(account, address, event)),
    );
    const instruments = instrumentResolver();
    const { transactions, tokens } = yield* materializeAccount(account, instruments);
    const holdings: Holding[] = [{ asset: ETHER, quantity: toUnits(snapshot.wei, ETH_DECIMALS) }, ...tokens].filter(
      (holding) => holding.quantity > 0,
    );
    yield* recordHoldings(account, holdings, instruments);
    return { fetched, transactions, holdings } satisfies AccountSync;
  },
  Effect.provideService(Database.Origin, 'system'),
);

/** Where an event sits within its transaction, so two transfers of one transaction never share a key. */
const positionOf = (event: ChainEvent): string => {
  switch (event.kind) {
    case 'transaction':
      return '';
    case 'internal':
      return event.row.traceId ?? event.row.index ?? `${event.row.from}>${event.row.to ?? ''}:${event.row.value}`;
    case 'token':
      return event.row.logIndex ?? `${event.row.contractAddress}:${event.row.from}>${event.row.to}:${event.row.value}`;
  }
};

const hashOf = (event: ChainEvent): string =>
  event.kind === 'internal' ? Ethereum.internalHash(event.row) : event.row.hash;

/**
 * A chain event as stored, keyed by account, kind, transaction hash and position, in the account's own feed, so
 * its history is complete on its own.
 */
export const makeRawEvent = (account: Finance.Account, address: string, event: ChainEvent): Ethereum.RawEvent =>
  Obj.make(Ethereum.RawEvent, {
    [Obj.Meta]: {
      keys: [{ source: ETHEREUM_CHAIN, id: `${account.id}/${event.kind}/${hashOf(event)}/${positionOf(event)}` }],
    },
    kind: event.kind,
    hash: hashOf(event),
    address,
    json: JSON.stringify(event.row),
    blockNumber: Number(event.row.blockNumber),
    timeStamp: Number(event.row.timeStamp),
  });

const decodeTransaction = Schema.decodeUnknownSync(Schema.fromJsonString(Ethereum.ExplorerTransaction));
const decodeInternal = Schema.decodeUnknownSync(Schema.fromJsonString(Ethereum.ExplorerInternal));
const decodeToken = Schema.decodeUnknownSync(Schema.fromJsonString(Ethereum.ExplorerTokenTransfer));

/** A stored event, decoded. */
export const decodeEvent = (raw: Ethereum.RawEvent): ChainEvent => {
  switch (raw.kind) {
    case 'transaction':
      return { kind: 'transaction', row: decodeTransaction(raw.json) };
    case 'internal':
      return { kind: 'internal', row: decodeInternal(raw.json) };
    case 'token':
      return { kind: 'token', row: decodeToken(raw.json) };
  }
};

const assetId = (asset: Asset): string => asset.contract ?? asset.symbol;

/** Resolves each asset's instrument once per sync. */
type InstrumentResolver = (asset: Asset) => Effect.Effect<Ref.Ref<Finance.Instrument>, unknown, Operation.Service>;

/**
 * Ether is keyed by asset (`crypto/ETH`), like every chain's native coin, and a token by its contract, since token
 * symbols are not unique; both carry their own symbol with asset class crypto, which the price provider quotes.
 */
const instrumentResolver = (): InstrumentResolver => {
  const resolved = new Map<string, Ref.Ref<Finance.Instrument>>();
  return (asset) => {
    const id = assetId(asset);
    const known = resolved.get(id);
    if (known) {
      return Effect.succeed(known);
    }
    return Operation.invoke(FinanceOperation.MaterializeInstrument, {
      key: asset.contract
        ? { source: ETHEREUM_CHAIN, id: asset.contract }
        : { source: CRYPTO_KEY_SOURCE, id: asset.symbol },
      name: asset.name,
      symbol: asset.symbol,
      assetClass: 'crypto',
      currency: QUOTE_CURRENCY,
    }).pipe(
      Effect.map(({ instrument }) => instrument),
      Effect.tap((instrument) => Effect.sync(() => resolved.set(id, instrument))),
    );
  };
};

/**
 * Records the ledger rows of every stored event the account takes part in, from its addresses' perspective: receives,
 * sends and the fees it paid, per asset. A row carries no cash (`amount` 0), since a crypto asset is a holding valued by
 * its price, not money in the portfolio's currency. Returns how many rows were new, and the token balances the rows add
 * up to.
 */
export const materializeAccount = Effect.fn('materializeAccount')(function* (
  account: Finance.Account,
  instruments: InstrumentResolver = instrumentResolver(),
) {
  // Imported accounts can hold checksummed (mixed-case) addresses, and the events are compared lowercased.
  const own = new Set((account.addresses ?? []).map(Ethereum.normalizeAddress));
  const raws = yield* rawEventsOf(account);
  const byHash = new Map<string, ChainEvent[]>();
  for (const raw of raws) {
    const event = decodeEvent(raw);
    const parties = [event.row.from, event.row.to].map((address) => (address ?? '').toLowerCase());
    if (parties.some((address) => own.has(address))) {
      byHash.set(raw.hash, [...(byHash.get(raw.hash) ?? []), event]);
    }
  }
  const movements = [...byHash].flatMap(([hash, events]) => movementsOf(hash, events, own));
  const tokens = tokenBalances(movements);
  if (movements.length === 0) {
    return { transactions: 0, tokens };
  }

  const accountRef = Ref.make(account);
  const rows: Finance.Transaction[] = [];
  for (const movement of movements) {
    const instrument = yield* instruments(movement.asset);
    rows.push(
      Finance.makeTransaction({
        key: { source: ETHEREUM_CHAIN, id: transactionKey(account, movement) },
        kind: movement.kind,
        date: movement.date,
        amount: 0,
        currency: QUOTE_CURRENCY,
        account: accountRef,
        instrument,
        symbol: movement.asset.symbol,
        quantity: movement.quantity,
        counterparty: movement.counterparty,
        description: describe(movement),
      }),
    );
  }
  const transactions = yield* appendLedgerRows(account, rows);
  return { transactions, tokens };
});

/**
 * Token balances as the account's stored transfers add them up. A balance that comes out negative means history the
 * sync has not read (a capped first sync), so it is left out rather than shown.
 */
const tokenBalances = (movements: readonly Movement[]): Holding[] => {
  const totals = new Map<string, Holding>();
  for (const movement of movements) {
    if (!movement.asset.contract) {
      continue;
    }
    const total = totals.get(movement.asset.contract);
    totals.set(movement.asset.contract, {
      asset: movement.asset,
      quantity: (total?.quantity ?? 0) + movement.quantity,
    });
  }
  return [...totals.values()]
    .map(({ asset, quantity }) => ({ asset, quantity: Number(quantity.toFixed(asset.decimals)) }))
    .filter((holding) => holding.quantity > 0);
};

/** Scoped to the account and asset, so a payment between two accounts of one portfolio is recorded on both sides. */
const transactionKey = (account: Finance.Account, movement: Movement): string =>
  movement.kind === 'fee'
    ? `${account.id}/${movement.hash}/fee`
    : `${account.id}/${movement.hash}/${assetId(movement.asset)}`;

const describe = (movement: Movement): string => {
  const amount = `${Math.abs(movement.quantity)} ${movement.asset.symbol}`;
  switch (movement.kind) {
    case 'deposit':
      return `Received ${amount}`;
    case 'withdrawal':
      return `Sent ${amount}`;
    case 'fee':
      return `Network fee ${amount}`;
  }
};

/** The lot holding one asset of an account: one open lot per account and asset, updated in place, removed when empty. */
const balanceKey = (account: Finance.Account, asset: Asset): string => `balance/${account.id}/${assetId(asset)}`;

/** Records the account's holdings as its open lots, and removes the lots of assets it no longer holds. */
export const recordHoldings = Effect.fn('recordHoldings')(function* (
  account: Finance.Account,
  holdings: readonly Holding[],
  instruments: InstrumentResolver = instrumentResolver(),
) {
  const lots = yield* lotsByKey(account, ETHEREUM_CHAIN, `balance/${account.id}/`);

  const held = new Set<string>();
  for (const { asset, quantity } of holdings) {
    const id = balanceKey(account, asset);
    held.add(id);
    const instrument = yield* instruments(asset);
    const existing = lots.get(id);
    if (existing) {
      Obj.update(existing, (existing) => {
        existing.quantity = quantity;
        existing.instrument = instrument;
      });
      continue;
    }
    yield* addLot(account, {
      key: { source: ETHEREUM_CHAIN, id },
      instrument,
      symbol: asset.symbol,
      quantity,
      currency: QUOTE_CURRENCY,
    });
  }
  for (const [id, lot] of lots) {
    if (!held.has(id)) {
      yield* Database.remove(lot);
    }
  }
});
