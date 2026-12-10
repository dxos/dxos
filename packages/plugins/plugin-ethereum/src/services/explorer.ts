//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';

import { Ethereum } from '#types';

import { EthereumRateLimitError, EthereumSyncError } from '../errors.ts';

/** Rows asked for per request; a shorter page is the last. */
export const PAGE_SIZE = 1000;

/** Bounds one list's first sync (20,000 rows); later syncs start at the newest stored block. */
export const MAX_PAGES = 20;

/** Where and how to reach an Etherscan-compatible API. */
export type ExplorerConfig = {
  readonly apiUrl: string;
  /** Etherscan requires one; Blockscout answers without, at a lower rate. */
  readonly apiKey?: string;
};

/** A transient failure (a timeout, a 5xx, a short throttle) is retried with backoff. */
const RETRY = Schedule.exponential('2 seconds').pipe(Schedule.upTo({ times: 5 }));

/** Explorers throttle bursts per second, so requests are spaced. */
const SPACING = '1 second';

/** A quota answer: keyless Blockscout allows 10 requests an hour, which no backoff within a sync outlasts. */
const QUOTA = /too many requests|rate limit/i;

/** Explorer answers for an empty history: `status` 0 with an empty list and one of these messages. */
const EMPTY = /^no .*found/i;

/** A request URL: the base may already carry a query (Etherscan v2's `?chainid=1`). */
export const explorerUrl = (config: ExplorerConfig, params: Record<string, string>): string => {
  const query = new URLSearchParams({ module: 'account', ...params });
  if (config.apiKey) {
    query.set('apikey', config.apiKey);
  }
  return `${config.apiUrl}${config.apiUrl.includes('?') ? '&' : '?'}${query.toString()}`;
};

/** The `result` of an explorer answer, failing on an error message. */
const resultOf = (
  url: string,
  envelope: Ethereum.ExplorerEnvelope,
): Effect.Effect<unknown, EthereumSyncError | EthereumRateLimitError> => {
  if (envelope.status === '0' && !(Array.isArray(envelope.result) && EMPTY.test(envelope.message ?? ''))) {
    const reason = typeof envelope.result === 'string' ? envelope.result : (envelope.message ?? 'error');
    return Effect.fail(
      QUOTA.test(reason)
        ? new EthereumRateLimitError({
            message: `${reason}. Add an "Ethereum block explorer" connection with an API key, or sync again in an hour.`,
          })
        : new EthereumSyncError({ message: `${redact(url)}: ${reason}` }),
    );
  }
  return Effect.succeed(envelope.result);
};

/** The URL without its API key, for messages. */
const redact = (url: string): string => url.replace(/apikey=[^&]*/, 'apikey=…');

const getResult = <A, I>(
  url: string,
  schema: Schema.Codec<A, I>,
): Effect.Effect<A, EthereumSyncError | EthereumRateLimitError, HttpClient.HttpClient> =>
  HttpClientRequest.get(url).pipe(
    HttpClientRequest.setHeader('accept', 'application/json'),
    HttpClient.execute,
    // The explorer lists no `b3` or `traceparent` in its CORS allowed headers, so a browser preflight carrying them fails.
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.delay(SPACING),
    // Blockscout answers its quota with a 429 whose body says so; reading the body tells it from a failure.
    Effect.flatMap((response) =>
      response.status === 429 ? Effect.succeed(response) : HttpClientResponse.filterStatusOk(response),
    ),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(Ethereum.ExplorerEnvelope)),
    Effect.scoped,
    Effect.timeout('30 seconds'),
    Effect.mapError((cause) => new EthereumSyncError({ message: `GET ${redact(url)} failed`, cause })),
    Effect.flatMap((envelope) => resultOf(url, envelope)),
    Effect.flatMap((result) =>
      Schema.decodeUnknownEffect(schema)(result).pipe(
        Effect.mapError((cause) => new EthereumSyncError({ message: `${redact(url)}: unreadable answer`, cause })),
      ),
    ),
    Effect.retry({ schedule: RETRY, while: (error) => !(error instanceof EthereumRateLimitError) }),
  );

/** An address's ether balance, in wei. */
export const fetchBalance = (config: ExplorerConfig, address: string) =>
  getResult(explorerUrl(config, { action: 'balance', address, tag: 'latest' }), Schema.String);

const listParams = (action: string, address: string, startBlock: number): Record<string, string> => ({
  action,
  address,
  startblock: String(startBlock),
  endblock: '99999999',
  sort: 'asc',
  page: '1',
  offset: String(PAGE_SIZE),
});

/** One page of an address's transactions, oldest first, from `startBlock` on. */
export const fetchTransactions = (config: ExplorerConfig, address: string, startBlock: number) =>
  getResult(explorerUrl(config, listParams('txlist', address, startBlock)), Schema.Array(Ethereum.ExplorerTransaction));

/** One page of an address's internal ether transfers, oldest first, from `startBlock` on. */
export const fetchInternal = (config: ExplorerConfig, address: string, startBlock: number) =>
  getResult(
    explorerUrl(config, listParams('txlistinternal', address, startBlock)),
    Schema.Array(Ethereum.ExplorerInternal),
  );

/** One page of an address's ERC-20 transfers, oldest first, from `startBlock` on. */
export const fetchTokenTransfers = (config: ExplorerConfig, address: string, startBlock: number) =>
  getResult(
    explorerUrl(config, listParams('tokentx', address, startBlock)),
    Schema.Array(Ethereum.ExplorerTokenTransfer),
  );

/**
 * Reads a list oldest first, page by page from `startBlock`, until a page is short or {@link MAX_PAGES} is reached.
 * A full page continues from its last block, inclusive, since that block may hold more rows; the caller deduplicates.
 */
export const collectRows = Effect.fn('collectRows')(function* <Row extends { readonly blockNumber: string }, E, R>(
  fetchPage: (startBlock: number) => Effect.Effect<readonly Row[], E, R>,
  startBlock: number,
  pageSize = PAGE_SIZE,
) {
  const rows: Row[] = [];
  let from = startBlock;
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = yield* fetchPage(from);
    rows.push(...batch);
    const last = batch.at(-1);
    if (batch.length < pageSize || !last) {
      break;
    }
    // A page filled by one block would repeat forever, so it moves past that block.
    const lastBlock = Number(last.blockNumber);
    from = lastBlock > from ? lastBlock : from + 1;
  }
  return rows;
});
