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
import { BitcoinAddressError } from '../errors.ts';
import {
  balanceOf,
  collectTransactions,
  fetchAddress,
  fetchTransactionPage,
  parseExtendedKey,
  scanExtendedKey,
} from '../services/index.ts';
import { type ChainSnapshot, accountsOf, recordSnapshot, storedByAddress } from './ledger.ts';

const handler: Operation.WithHandler<typeof BitcoinOperation.SyncAccounts> = BitcoinOperation.SyncAccounts.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, account: accountRef, apiUrl = DEFAULT_ESPLORA_URL }) {
      const portfolio = yield* Database.load(portfolioRef);
      yield* Ledger.migratePortfolio(portfolio);
      const accounts = accountRef ? [yield* Database.load(accountRef)] : yield* accountsOf(portfolio);

      let fetched = 0;
      let transactions = 0;
      const balances: { account: string; quantity: number }[] = [];
      // Accounts and addresses are read one at a time: public Esplora instances rate-limit bursts.
      for (const account of accounts) {
        const stored = storedByAddress(yield* Ledger.items(account, Bitcoin.RawTransaction));
        const snapshot = yield* readChain(apiUrl, account.addresses ?? [], stored);
        const result = yield* recordSnapshot(account, snapshot);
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

/**
 * Reads the confirmed balances of an account's addresses, and their transactions newer than the ones already stored.
 * An extended public key stands for every address its wallet has used, found by walking its branches.
 */
const readChain = Effect.fn('readChain')(function* (
  apiUrl: string,
  watched: readonly string[],
  stored: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const totals = new Map<string, Bitcoin.EsploraAddress>();
  const lookup = Effect.fn(function* (address: string) {
    const known = totals.get(address);
    if (known) {
      return known;
    }
    const fetched = yield* fetchAddress(apiUrl, address);
    totals.set(address, fetched);
    return fetched;
  });
  const addresses: string[] = [];
  for (const entry of watched) {
    if (!Bitcoin.isExtendedKey(entry)) {
      addresses.push(entry);
      continue;
    }
    const extended = parseExtendedKey(entry);
    if (!extended) {
      return yield* Effect.fail(new BitcoinAddressError({ message: `Not a valid extended public key: ${entry}` }));
    }
    addresses.push(
      ...(yield* scanExtendedKey(extended, (address) =>
        lookup(address).pipe(Effect.map((totals) => totals.chain_stats.tx_count > 0)),
      )),
    );
  }

  let balance = 0;
  const transactions: ChainSnapshot['transactions'][number][] = [];
  for (const address of new Set(addresses)) {
    balance += balanceOf(yield* lookup(address));
    const fresh = yield* collectTransactions(
      (lastTxid) => fetchTransactionPage(apiUrl, address, lastTxid),
      (txid) => stored.get(address)?.has(txid) ?? false,
    );
    transactions.push(...fresh.map((transaction) => ({ address, transaction })));
  }
  return { balance, addresses: [...new Set(addresses)], transactions } satisfies ChainSnapshot;
}, Effect.provide(FetchHttpClient.layer));
