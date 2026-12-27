//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Obj, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { Ethereum } from '#types';

// Every read and write of stored history goes through plugin-finance's Ledger here, so a change to where history lives
// changes only this module.

/** The account's stored raw events. */
export const rawEventsOf = (account: Finance.Account) => Ledger.items(account, Ethereum.RawEvent);

/** Appends the raw events the account has not stored yet; returns how many were new. */
export const appendRawEvents = (account: Finance.Account, events: readonly Ethereum.RawEvent[]) =>
  Ledger.appendNew(account, Ethereum.RawEvent, events);

/** Appends the ledger rows the account has not recorded yet; returns how many were new. */
export const appendLedgerRows = (account: Finance.Account, rows: readonly Finance.Transaction[]) =>
  Ledger.appendTransactions(account, rows);

/** The ledger rows of an account, or of every account of a portfolio. */
export const ledgerRowsOf = (owner: Finance.Account | Finance.Portfolio) => Ledger.items(owner, Finance.Transaction);

/** The open lots of an account, or of every account of a portfolio. */
export const lotsOf = (owner: Finance.Account | Finance.Portfolio) => Ledger.lotsOf(owner);

/** What an open lot of the account is made from. */
export type LotProps = {
  readonly key: Finance.ForeignKey;
  readonly instrument: Ref.Ref<Finance.Instrument>;
  readonly symbol: string;
  readonly quantity: number;
  readonly currency: string;
};

/** Adds an open lot of the account, which owns it. */
export const addLot = (
  account: Finance.Account,
  { key, ...fields }: LotProps,
): Effect.Effect<Finance.Lot, never, Database.Service> =>
  Database.add(
    Obj.make(Finance.Lot, {
      [Obj.Meta]: { keys: [{ ...key }] },
      [Obj.Parent]: account,
      account: Ref.make(account),
      ...fields,
    }),
  );

/** The account's open lots, by the foreign key this plugin gave each. */
export const lotsByKey = Effect.fn('lotsByKey')(function* (account: Finance.Account, source: string, prefix: string) {
  const lots = new Map<string, Finance.Lot>();
  for (const lot of yield* lotsOf(account)) {
    const key = Ledger.foreignKeysOf(lot).find((key) => key.source === source && key.id.startsWith(prefix));
    if (key) {
      lots.set(key.id, lot);
    }
  }
  return lots;
});
