//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { Bitcoin, BitcoinOperation } from '#types';

import { DEFAULT_ESPLORA_URL } from '../constants.ts';
import { balanceOf, collectTransactions, fetchAddress, fetchTransactionPage } from '../services/index.ts';
import { type ChainSnapshot, accountsOf, recordSnapshot, storedByAddress } from './ledger.ts';

const handler: Operation.WithHandler<typeof BitcoinOperation.SyncAccounts> = BitcoinOperation.SyncAccounts.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, account: accountRef, apiUrl = DEFAULT_ESPLORA_URL }) {
      const portfolio = yield* Database.load(portfolioRef);
      const accounts = accountRef ? [yield* Database.load(accountRef)] : yield* accountsOf(portfolio);
      const feed = yield* Database.load(portfolio.feed);
      const stored = storedByAddress(yield* Ledger.items(feed, Bitcoin.RawTransaction));

      let fetched = 0;
      let transactions = 0;
      const balances: { account: string; quantity: number }[] = [];
      // Accounts and addresses are read one at a time: public Esplora instances rate-limit bursts.
      for (const account of accounts) {
        const snapshot = yield* readChain(apiUrl, account.addresses ?? [], stored);
        const result = yield* recordSnapshot(portfolio, account, snapshot);
        fetched += result.fetched;
        transactions += result.transactions;
        balances.push({ account: account.name, quantity: result.quantity });
      }
      return { accounts: accounts.length, fetched, transactions, balances };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;

/** Reads the addresses' confirmed balances and their transactions newer than the ones already stored. */
const readChain = Effect.fn('readChain')(function* (
  apiUrl: string,
  addresses: readonly string[],
  stored: ReadonlyMap<string, ReadonlySet<string>>,
) {
  let balance = 0;
  const transactions: ChainSnapshot['transactions'][number][] = [];
  for (const address of addresses) {
    balance += balanceOf(yield* fetchAddress(apiUrl, address));
    const fresh = yield* collectTransactions(
      (lastTxid) => fetchTransactionPage(apiUrl, address, lastTxid),
      (txid) => stored.get(address)?.has(txid) ?? false,
    );
    transactions.push(...fresh.map((transaction) => ({ address, transaction })));
  }
  return { balance, transactions } satisfies ChainSnapshot;
}, Effect.provide(FetchHttpClient.layer));
