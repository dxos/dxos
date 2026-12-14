//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { Obj } from '@dxos/echo';

import { parseChart } from './daily-bars.ts';

const CHART = JSON.stringify({
  chart: {
    result: [
      {
        timestamp: [1794580200, 1794666600, 1794753000],
        indicators: {
          quote: [
            {
              open: [180, 182, null],
              high: [185, 186, null],
              low: [179, 180, null],
              close: [184, 182.16, null],
              volume: [1e6, 2e6, null],
            },
          ],
        },
      },
    ],
  },
});

describe('Yahoo chart', () => {
  test('daily bars with returns, skipping a bar with no close', () => {
    const bars = parseChart('AAPL', CHART, Date.UTC(2026, 10, 20));
    expect(bars.map(({ date, values }) => [date, values.close, values.changePercent])).toEqual([
      ['2026-11-13', 184, undefined],
      ['2026-11-14', 182.16, -1],
    ]);
    expect(Obj.getMeta(bars[1]).keys).toEqual([{ source: 'query1.finance.yahoo.com', id: 'AAPL@2026-11-14' }]);
  });

  test('the bar of a session still open is left out until it closes', () => {
    // 2026-11-16 14:30 to 21:00 UTC.
    const session = { start: 1794839400, end: 1794862800 };
    const chart = JSON.stringify({
      chart: {
        result: [
          {
            meta: { currentTradingPeriod: { regular: session } },
            timestamp: [1794753000, session.start],
            indicators: {
              quote: [{ open: [180, 182], high: [185, 186], low: [179, 180], close: [184, 183], volume: [1e6, 5e5] }],
            },
          },
        ],
      },
    });
    const dates = (now: number) => parseChart('AAPL', chart, now).map(({ date }) => date);
    expect(dates((session.start + 3600) * 1000)).toEqual(['2026-11-15']);
    expect(dates(session.end * 1000)).toEqual(['2026-11-15', '2026-11-16']);
  });

  test('without session metadata, a bar from the last 24 hours is left out as possibly open', () => {
    // The newest bar opens 2026-11-14 14:30 UTC.
    const newest = 1794666600 * 1000;
    const dates = (now: number) => parseChart('AAPL', CHART, now).map(({ date }) => date);
    expect(dates(newest + 3600 * 1000)).toEqual(['2026-11-13']);
    expect(dates(newest + 24 * 3600 * 1000)).toEqual(['2026-11-13', '2026-11-14']);
  });
});
