//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';

import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { Ethereum, EthereumOperation } from '#types';

import { DEFAULT_EXPLORER_URL, EXPLORER_SOURCE } from '../constants.ts';
import {
  type ChainEvent,
  type ExplorerConfig,
  collectRows,
  fetchBalance,
  fetchInternal,
  fetchTokenTransfers,
  fetchTransactions,
} from '../services/index.ts';
import { type ChainSnapshot, accountsOf, listId, recordSnapshot, startBlocks } from './ledger.ts';
import { rawEventsOf } from './store.ts';

const handler: Operation.WithHandler<typeof EthereumOperation.SyncAccounts> = EthereumOperation.SyncAccounts.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, account: accountRef, apiUrl }) {
      const portfolio = yield* Database.load(portfolioRef);
      yield* Ledger.migratePortfolio(portfolio);
      const accounts = accountRef ? [yield* Database.load(accountRef)] : yield* accountsOf(portfolio);
      const config = yield* explorerConfig(apiUrl);

      let fetched = 0;
      let transactions = 0;
      const balances: { account: string; symbol: string; quantity: number }[] = [];
      // Accounts, addresses and lists are read one at a time: keyless explorers rate-limit bursts.
      for (const account of accounts) {
        const starts = startBlocks(yield* rawEventsOf(account));
        const snapshot = yield* readChain(config, account.addresses ?? [], starts);
        const result = yield* recordSnapshot(account, snapshot);
        fetched += result.fetched;
        transactions += result.transactions;
        balances.push(
          ...result.holdings.map(({ asset, quantity }) => ({ account: account.name, symbol: asset.symbol, quantity })),
        );
      }
      return { accounts: accounts.length, fetched, transactions, balances };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;

/**
 * The explorer to read: the URL given, else the explorer connection's (its account field) with its key, else keyless
 * Blockscout. A connection is optional, so its absence is not an error.
 */
const explorerConfig = Effect.fn('explorerConfig')(function* (apiUrl: string | undefined) {
  const credentials = yield* Credential.CredentialsService;
  const [connection] = yield* Effect.promise(() => credentials.queryCredentials({ service: EXPLORER_SOURCE }));
  const url = apiUrl?.trim() || connection?.account?.trim() || DEFAULT_EXPLORER_URL;
  return {
    apiUrl: url.replace(/\/+$/, ''),
    ...(connection?.apiKey ? { apiKey: connection.apiKey } : {}),
  } satisfies ExplorerConfig;
});

/** Reads the addresses' ether balances and their events from the newest block already stored on. */
const readChain = Effect.fn('readChain')(function* (
  config: ExplorerConfig,
  addresses: readonly string[],
  starts: ReadonlyMap<string, number>,
) {
  let wei = 0n;
  const events: ChainSnapshot['events'][number][] = [];
  const from = (address: string, kind: Ethereum.EventKind) => starts.get(listId(address, kind)) ?? 0;
  for (const address of addresses) {
    wei += BigInt(yield* fetchBalance(config, address));
    const transactions = yield* collectRows(
      (start) => fetchTransactions(config, address, start),
      from(address, 'transaction'),
    );
    const internal = yield* collectRows((start) => fetchInternal(config, address, start), from(address, 'internal'));
    const tokens = yield* collectRows((start) => fetchTokenTransfers(config, address, start), from(address, 'token'));
    const listed: ChainEvent[] = [
      ...transactions.map((row) => ({ kind: 'transaction' as const, row })),
      ...internal.map((row) => ({ kind: 'internal' as const, row })),
      ...tokens.map((row) => ({ kind: 'token' as const, row })),
    ];
    events.push(...listed.map((event) => ({ address, event })));
  }
  return { wei, events } satisfies ChainSnapshot;
}, Effect.provide(FetchHttpClient.layer));
