//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';

import { Bitcoin } from '#types';

import { BitcoinSyncError } from '../errors.ts';

/** Esplora answers 25 confirmed transactions per page; a shorter page is the last. */
export const PAGE_SIZE = 25;

/** Bounds one address's first sync (5,000 transactions); later syncs stop at the first transaction already stored. */
export const MAX_PAGES = 200;

/** Public Esplora instances answer 429 under load; each request is retried with backoff before the sync fails. */
const RETRY = Schedule.exponential('1 second').pipe(Schedule.upTo({ times: 4 }));

const getJson = <A, I>(
  url: string,
  schema: Schema.Codec<A, I>,
): Effect.Effect<A, BitcoinSyncError, HttpClient.HttpClient> =>
  HttpClientRequest.get(url).pipe(
    HttpClientRequest.setHeader('accept', 'application/json'),
    HttpClient.execute,
    // The explorer lists no `b3` or `traceparent` in its CORS allowed headers, so a browser preflight carrying them fails.
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
    Effect.scoped,
    Effect.timeout('30 seconds'),
    Effect.retry(RETRY),
    Effect.mapError((cause) => new BitcoinSyncError({ message: `GET ${url} failed`, cause })),
  );

/** An address's confirmed totals. */
export const fetchAddress = (apiUrl: string, address: string) =>
  getJson(`${apiUrl}/address/${address}`, Bitcoin.EsploraAddress);

/** One page of an address's confirmed transactions, newest first, after `lastTxid` when given. */
export const fetchTransactionPage = (apiUrl: string, address: string, lastTxid?: string) =>
  getJson(
    lastTxid ? `${apiUrl}/address/${address}/txs/chain/${lastTxid}` : `${apiUrl}/address/${address}/txs/chain`,
    Schema.Array(Bitcoin.EsploraTransaction),
  );

/** An address's confirmed balance, in satoshis. */
export const balanceOf = (address: Bitcoin.EsploraAddress): number =>
  address.chain_stats.funded_txo_sum - address.chain_stats.spent_txo_sum;

/**
 * Reads an address's confirmed transactions newest first, page by page, until a page is short, holds a transaction
 * already stored (`isKnown`), or {@link MAX_PAGES} is reached. Returns the transactions not stored yet.
 */
export const collectTransactions = Effect.fn('collectTransactions')(function* <E, R>(
  fetchPage: (lastTxid?: string) => Effect.Effect<readonly Bitcoin.EsploraTransaction[], E, R>,
  isKnown: (txid: string) => boolean,
) {
  const fresh: Bitcoin.EsploraTransaction[] = [];
  let lastTxid: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const transactions = yield* fetchPage(lastTxid);
    for (const transaction of transactions) {
      if (isKnown(transaction.txid)) {
        return fresh;
      }
      fresh.push(transaction);
    }
    const last = transactions.at(-1);
    if (transactions.length < PAGE_SIZE || !last) {
      return fresh;
    }
    lastTxid = last.txid;
  }
  return fresh;
});
