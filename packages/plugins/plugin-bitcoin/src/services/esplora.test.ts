//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';

import { DEFAULT_ESPLORA_URL } from '../constants.ts';
import { GENESIS, HAL, addressFixture, pagesFixture } from '../testing/fixtures.ts';
import { balanceOf, collectTransactions, fetchAddress, fetchTransactionPage } from './esplora.ts';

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
  it.effect("carry no trace headers, which fail the explorer's CORS preflight in a browser", ({ expect }) => {
    const { sent, layer } = recordingClient(addressFixture(HAL));
    return Effect.gen(function* () {
      yield* fetchAddress(DEFAULT_ESPLORA_URL, HAL);
      expect(sent).toHaveLength(1);
      expect(Object.keys(sent[0])).toEqual(['accept']);
    }).pipe(Effect.provide(layer));
  });
});

/** Serves the recorded pages the way Esplora pages: the page after the one ending in `lastTxid`. */
const recordedPages = (address: string) => {
  const pages = pagesFixture(address);
  return (lastTxid?: string) =>
    Effect.succeed(
      lastTxid === undefined ? pages[0] : (pages[pages.findIndex((page) => page.at(-1)?.txid === lastTxid) + 1] ?? []),
    );
};

describe('collectTransactions', () => {
  it.effect('a first sync reads every page, until the short last one', ({ expect }) =>
    Effect.gen(function* () {
      const transactions = yield* collectTransactions(recordedPages(HAL), () => false);
      expect(transactions).toHaveLength(61);
      expect(new Set(transactions.map((transaction) => transaction.txid)).size).toBe(61);
    }),
  );

  it.effect('a later sync stops at the newest transaction already stored', ({ expect }) =>
    Effect.gen(function* () {
      const [, second] = pagesFixture(HAL);
      const stored = new Set(second.slice(4).map((transaction) => transaction.txid));
      const transactions = yield* collectTransactions(recordedPages(HAL), (txid) => stored.has(txid));
      expect(transactions).toHaveLength(25 + 4);
    }),
  );

  it.effect('nothing new reads one page', ({ expect }) =>
    Effect.gen(function* () {
      let pages = 0;
      const fetchPage = recordedPages(HAL);
      const transactions = yield* collectTransactions(
        (lastTxid) => Effect.sync(() => pages++).pipe(Effect.andThen(fetchPage(lastTxid))),
        () => true,
      );
      expect(transactions).toEqual([]);
      expect(pages).toBe(1);
    }),
  );
});

describe('balanceOf', () => {
  it('is what was funded less what was spent, on chain', ({ expect }) => {
    expect(balanceOf(addressFixture(GENESIS))).toBe(5_774_016_643);
    expect(balanceOf(addressFixture(HAL))).toBe(0);
  });
});

// Reads the public API; run with BITCOIN_LIVE=1.
describe.skipIf(!process.env.BITCOIN_LIVE)('Esplora (live)', () => {
  it.effect(
    'answers the shapes the plugin decodes',
    ({ expect }) =>
      Effect.gen(function* () {
        const address = yield* fetchAddress(DEFAULT_ESPLORA_URL, HAL);
        expect(address.address).toBe(HAL);
        const page = yield* fetchTransactionPage(DEFAULT_ESPLORA_URL, HAL);
        expect(page).toHaveLength(25);
        const next = yield* fetchTransactionPage(DEFAULT_ESPLORA_URL, HAL, page.at(-1)?.txid);
        expect(next[0]?.txid).not.toBe(page[0]?.txid);
      }).pipe(Effect.provide(FetchHttpClient.layer)),
    30_000,
  );
});
