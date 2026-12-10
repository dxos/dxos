//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';

import { DEFAULT_EXPLORER_URL } from '../constants.ts';
import { FORWARDER, tokenTransfersFixture } from '../testing/fixtures.ts';
import { collectRows, explorerUrl, fetchBalance, fetchTokenTransfers } from './explorer.ts';

/** A client that answers every request with `body` and keeps the headers each request was sent with. */
const recordingClient = (body: unknown) => {
  const sent: Record<string, string>[] = [];
  const client = HttpClient.make((request) =>
    Effect.sync(() => {
      sent.push({ ...request.headers });
      return HttpClientResponse.fromWeb(request, new Response(JSON.stringify(body), { status: 200 }));
    }),
  );
  return { sent, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

describe('requests', () => {
  it.live("carry no trace headers, which fail the explorer's CORS preflight in a browser", ({ expect }) => {
    const { sent, layer } = recordingClient({ status: '1', message: 'OK', result: '0' });
    return Effect.gen(function* () {
      yield* fetchBalance({ apiUrl: DEFAULT_EXPLORER_URL }, FORWARDER);
      expect(sent).toHaveLength(1);
      expect(Object.keys(sent[0])).toEqual(['accept']);
    }).pipe(Effect.provide(layer));
  });
});

describe('explorerUrl', () => {
  it('appends to a base that already carries a query, with the key', ({ expect }) => {
    expect(
      explorerUrl({ apiUrl: 'https://api.etherscan.io/v2/api?chainid=1', apiKey: 'KEY' }, { action: 'balance' }),
    ).toBe('https://api.etherscan.io/v2/api?chainid=1&module=account&action=balance&apikey=KEY');
    expect(explorerUrl({ apiUrl: DEFAULT_EXPLORER_URL }, { action: 'balance' })).toBe(
      `${DEFAULT_EXPLORER_URL}?module=account&action=balance`,
    );
  });
});

describe('collectRows', () => {
  const rows = tokenTransfersFixture(FORWARDER);
  const pageFrom = (pageSize: number, requests: number[]) => (startBlock: number) =>
    Effect.sync(() => {
      requests.push(startBlock);
      return rows.filter((row) => Number(row.blockNumber) >= startBlock).slice(0, pageSize);
    });

  it.effect('reads every page, continuing from the last block of a full one', ({ expect }) =>
    Effect.gen(function* () {
      const requests: number[] = [];
      const collected = yield* collectRows(pageFrom(6, requests), 0, 6);
      const unique = new Set(collected.map((row) => `${row.hash}/${row.logIndex}`));
      expect(unique.size).toBe(rows.length);
      expect(requests[0]).toBe(0);
      expect(requests.length).toBeGreaterThan(3);
    }),
  );

  it.effect('a sync from the newest stored block reads one short page', ({ expect }) =>
    Effect.gen(function* () {
      const requests: number[] = [];
      const newest = Number(rows.at(-1)?.blockNumber);
      const collected = yield* collectRows(pageFrom(6, requests), newest, 6);
      expect(requests).toEqual([newest]);
      expect(collected.every((row) => Number(row.blockNumber) === newest)).toBe(true);
    }),
  );
});

// Reads the live explorer; run with ETHEREUM_LIVE=1.
describe.skipIf(!process.env.ETHEREUM_LIVE)('live Blockscout', () => {
  it.effect(
    'answers the recorded address',
    ({ expect }) =>
      Effect.gen(function* () {
        const config = { apiUrl: DEFAULT_EXPLORER_URL };
        const wei = yield* fetchBalance(config, FORWARDER);
        expect(BigInt(wei) >= 0n).toBe(true);
        const transfers = yield* fetchTokenTransfers(config, FORWARDER, 0);
        expect(transfers.length).toBeGreaterThanOrEqual(tokenTransfersFixture(FORWARDER).length);
      }).pipe(Effect.provide(FetchHttpClient.layer)),
    60_000,
  );
});
