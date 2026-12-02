//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Ref } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

/** Foreign-key source of transactions recorded from a document, scoped by the document's own row ids. */
export const IMPORT_SOURCE = 'org.dxos.plugin.finance.import';

/** The instrument a transaction names: one already in the space under that symbol, else a new one keyed by ticker. */
const instrumentFor = Effect.fn(function* (symbol: string, exchange: string | undefined) {
  const upper = symbol.toUpperCase();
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
    key: exchange ? { source: Finance.tickerSource(exchange), id: upper } : { source: 'ticker', id: upper },
    symbol: upper,
    exchange,
  });
  return instrument;
});

const handler: Operation.WithHandler<typeof FinanceOperation.AddTransactions> = FinanceOperation.AddTransactions.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, account: accountInput, transactions }) {
      const portfolio = portfolioRef ? yield* Database.load(portfolioRef) : undefined;
      const feed = portfolio ? yield* Database.load(portfolio.feed) : undefined;
      const account = accountInput ? yield* Ledger.findOrCreateAccount(accountInput, portfolio) : undefined;
      const accountRef = account ? Ref.make(account) : undefined;

      const candidates: Finance.Transaction[] = [];
      for (const { id, symbol, exchange, ...row } of transactions) {
        const instrument = symbol ? yield* instrumentFor(symbol, exchange) : undefined;
        const fields = {
          ...row,
          ...(symbol ? { symbol: symbol.toUpperCase() } : {}),
          ...(instrument ? { instrument } : {}),
          ...(accountRef ? { account: accountRef } : {}),
        };
        // A row with no id of its own is keyed by its content, so a second import of the same document adds nothing.
        const rowId = id ? `${account?.id ?? ''}|${id}` : Ledger.transactionIdentity(fields);
        candidates.push(Finance.makeTransaction({ ...fields, key: { source: IMPORT_SOURCE, id: rowId } }));
      }
      const added = yield* Ledger.appendTransactions(feed, candidates);
      return { added, skipped: transactions.length - added, ...(accountRef ? { account: accountRef } : {}) };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
