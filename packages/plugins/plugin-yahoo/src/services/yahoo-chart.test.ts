//
// Copyright 2026 DXOS.org
//

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'vitest';

import { fetchPriceHistory, parsePriceHistory, yahooTicker } from './yahoo-chart.ts';

// A real 5y weekly AAPL response, trimmed to six bars, with the second bar's close removed to stand for a halt.
const chartFixture = readFileSync(
  fileURLToPath(new URL('./__fixtures__/yahoo-chart-aapl-5y.json', import.meta.url)),
  'utf8',
);

describe('parsePriceHistory', () => {
  test('closes by day, oldest first, in the listing currency, skipping a bar with no close', ({ expect }) => {
    expect(parsePriceHistory(chartFixture)).toEqual({
      currency: 'USD',
      prices: [
        { date: '2021-11-29', close: 161.84 },
        { date: '2021-12-13', close: 171.14 },
        { date: '2021-12-20', close: 176.28 },
        { date: '2026-11-30', close: 351.19 },
        { date: '2026-12-01', close: 351.19 },
      ],
      source: 'Yahoo Finance',
    });
  });

  test('an FX rate keeps its precision', ({ expect }) => {
    const chart = {
      chart: {
        result: [
          {
            meta: { currency: 'USD' },
            timestamp: [1704153600],
            indicators: { quote: [{ open: [null], high: [null], low: [null], close: [0.2536798417568], volume: [0] }] },
          },
        ],
      },
    };
    expect(parsePriceHistory(JSON.stringify(chart)).prices).toEqual([{ date: '2024-01-02', close: 0.25367984 }]);
  });

  test('a response with no result has no prices', ({ expect }) => {
    expect(parsePriceHistory(JSON.stringify({ chart: { result: [] } }))).toEqual({
      prices: [],
      source: 'Yahoo Finance',
    });
  });
});

describe('yahooTicker', () => {
  test('quotes a crypto asset against the dollar', ({ expect }) => {
    expect(yahooTicker({ symbol: 'wld', assetClass: 'crypto' })).toBe('WLD-USD');
    expect(yahooTicker({ symbol: 'BTC', exchange: 'CRYPTO' })).toBe('BTC-USD');
    expect(yahooTicker({ symbol: 'ETH-EUR', assetClass: 'crypto' })).toBe('ETH-EUR');
  });

  test("adds a listing's exchange suffix outside the US", ({ expect }) => {
    expect(yahooTicker({ symbol: 'ACWD', exchange: 'LSE' })).toBe('ACWD.L');
    expect(yahooTicker({ symbol: 'ASWC', exchange: 'XETRA' })).toBe('ASWC.DE');
    expect(yahooTicker({ symbol: 'CDR', exchange: 'WSE' })).toBe('CDR.WA');
    expect(yahooTicker({ symbol: 'CDR.WA', exchange: 'WSE' })).toBe('CDR.WA');
  });

  test('writes a US share class with a dash and keeps other symbols', ({ expect }) => {
    expect(yahooTicker({ symbol: 'BRK.B', exchange: 'NYSE' })).toBe('BRK-B');
    expect(yahooTicker({ symbol: 'AAPL', exchange: 'NASDAQ' })).toBe('AAPL');
    expect(yahooTicker({ symbol: 'CDR.WA' })).toBe('CDR.WA');
    expect(yahooTicker({ symbol: 'PLNUSD=X' })).toBe('PLNUSD=X');
  });
});

describe('fetchPriceHistory', () => {
  test('asks for the interval of the range with a browser user agent', async ({ expect }) => {
    const requests: { url: string; userAgent: string | null }[] = [];
    const history = await fetchPriceHistory({
      ticker: yahooTicker({ symbol: 'BRK.B' }),
      range: '5y',
      fetchImpl: async (url, init) => {
        requests.push({ url: url.toString(), userAgent: new Headers(init.headers).get('user-agent') });
        return new Response(chartFixture, { status: 200 });
      },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('https://query1.finance.yahoo.com/v8/finance/chart/BRK-B?range=5y&interval=1wk');
    expect(requests[0].userAgent).toMatch(/^Mozilla\//);
    expect(history.prices).toHaveLength(5);
  });

  test('asks for daily bars between a day and now when given `since`', async ({ expect }) => {
    const urls: string[] = [];
    await fetchPriceHistory({
      ticker: 'PLNUSD=X',
      since: '2024-01-02',
      now: Date.parse('2024-01-10T12:00:00Z'),
      fetchImpl: async (url) => {
        urls.push(url.toString());
        return new Response(chartFixture, { status: 200 });
      },
    });
    expect(urls).toEqual([
      'https://query1.finance.yahoo.com/v8/finance/chart/PLNUSD%3DX?period1=1704153600&period2=1704888000&interval=1d',
    ]);
  });

  test('a refused request fails', async ({ expect }) => {
    await expect(
      fetchPriceHistory({ ticker: 'AAPL', fetchImpl: async () => new Response('', { status: 429 }) }),
    ).rejects.toThrow(/429/);
  });
});
