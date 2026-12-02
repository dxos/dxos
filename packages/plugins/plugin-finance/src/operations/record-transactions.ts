//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, type Feed, Filter, Ref } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

/** The instrument a transaction names: by ISIN when given, else one already in the space under that symbol, else a new one keyed by ticker. */
const instrumentFor = Effect.fn(function* ({
  symbol,
  exchange,
  isin,
}: {
  symbol?: string;
  exchange?: string;
  isin?: string;
}) {
  const upper = symbol?.toUpperCase();
  const tickerKey = upper
    ? exchange
      ? { source: Finance.tickerSource(exchange), id: upper }
      : { source: 'ticker', id: upper }
    : undefined;
  if (isin) {
    const { instrument } = yield* Operation.invoke(FinanceOperation.MaterializeInstrument, {
      key: { source: Finance.ISIN_SOURCE, id: isin.toUpperCase() },
      symbol: upper ?? isin.toUpperCase(),
      exchange,
      ...(tickerKey ? { extraKeys: [tickerKey] } : {}),
    });
    return instrument;
  }
  if (!upper || !tickerKey) {
    return undefined;
  }
  const known = yield* Database.query(Filter.type(Finance.Instrument)).run;
  const match = known.find(
    (instrument) =>
      instrument.symbol.toUpperCase() === upper &&
      (exchange === undefined ||
        instrument.exchange === undefined ||
        instrument.exchange.toUpperCase() === exchange.toUpperCase()),
  );
  if (match) {
    return Ref.make(match);
  }
  const { instrument } = yield* Operation.invoke(FinanceOperation.MaterializeInstrument, {
    key: tickerKey,
    symbol: upper,
    exchange,
  });
  return instrument;
});

/** A transaction to record; `isin` identifies the instrument where the source states one. */
export type TransactionRecord = FinanceOperation.TransactionInput & { readonly isin?: string };

/**
 * Records transactions under one account in a portfolio feed (or the space, with no feed), keyed by `source`. A row's
 * own id scopes by account; a row without one is keyed by its content, so a second import of the same document adds
 * nothing. Returns how many were added.
 */
export const recordTransactions = Effect.fn('recordTransactions')(function* ({
  feed,
  account,
  transactions,
  source,
}: {
  feed: Feed.Feed | undefined;
  account: Finance.Account | undefined;
  transactions: ReadonlyArray<TransactionRecord>;
  source: string;
}) {
  const accountRef = account ? Ref.make(account) : undefined;
  const candidates: Finance.Transaction[] = [];
  for (const { id, symbol, exchange, isin, ...row } of transactions) {
    const instrument = symbol || isin ? yield* instrumentFor({ symbol, exchange, isin }) : undefined;
    const fields = {
      ...row,
      ...(symbol ? { symbol: symbol.toUpperCase() } : {}),
      ...(instrument ? { instrument } : {}),
      ...(accountRef ? { account: accountRef } : {}),
    };
    const rowId = id ? `${account?.id ?? ''}|${id}` : Ledger.transactionIdentity(fields);
    candidates.push(Finance.makeTransaction({ ...fields, key: { source, id: rowId } }));
  }
  return yield* Ledger.appendTransactions(feed, candidates);
});
