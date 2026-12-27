//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type TransactionInfo } from './model.ts';
import { buildPosition } from './position.ts';

const row = (
  fields: Partial<TransactionInfo> & Pick<TransactionInfo, 'date' | 'kind' | 'amount'>,
): TransactionInfo => ({
  id: `${fields.date}-${fields.kind}`,
  currency: 'USD',
  account: 'a',
  ...fields,
});

const TRADES: TransactionInfo[] = [
  row({
    date: '2026-01-02',
    kind: 'buy',
    amount: -1_000,
    instrument: 'msft',
    symbol: 'MSFT',
    quantity: 10,
    price: 100,
  }),
  row({
    date: '2026-02-02',
    kind: 'buy',
    amount: -1_200,
    instrument: 'msft',
    symbol: 'MSFT',
    quantity: 10,
    price: 120,
  }),
  row({ date: '2026-03-02', kind: 'sell', amount: 650, instrument: 'msft', symbol: 'MSFT', quantity: -5, price: 130 }),
  row({ date: '2026-03-10', kind: 'dividend', amount: 12, symbol: 'MSFT' }),
  row({ date: '2026-03-10', kind: 'tax', amount: -1.8, symbol: 'MSFT' }),
  row({ date: '2026-03-11', kind: 'buy', amount: -500, instrument: 'aapl', symbol: 'AAPL', quantity: 5, price: 100 }),
];

describe('buildPosition', () => {
  test('a position known from trades: average cost, realized P&L and income', ({ expect }) => {
    const position = buildPosition({
      instrument: { id: 'msft', symbol: 'MSFT' },
      lots: [],
      transactions: TRADES,
      today: '2026-04-01',
    });
    expect(position.quantity).toBe(15);
    // 20 shares at 110 average; 5 sold at 130 realize 100.
    expect(position.realized).toBeCloseTo(100);
    expect(position.cost).toBeCloseTo(1_650);
    expect(position.markPrice).toBe(130);
    expect(position.value).toBeCloseTo(1_950);
    expect(position.unrealized).toBeCloseTo(300);
    expect(position.dividends).toBe(12);
    expect(position.tax).toBe(-1.8);
    // The symbol-only dividend counts; AAPL does not.
    expect(position.transactions).toHaveLength(5);
    expect(position.series.map(({ date }) => date)).toEqual(['2026-01-02', '2026-02-02', '2026-03-02', '2026-04-01']);
    expect(position.totalReturn).toBeCloseTo((300 + 100 + 12 - 1.8) / 2_200);
  });

  test('open lots are authoritative for quantity, value and cost', ({ expect }) => {
    const position = buildPosition({
      instrument: { id: 'msft', symbol: 'MSFT' },
      lots: [
        {
          instrument: 'msft',
          symbol: 'MSFT',
          account: 'a',
          quantity: 15,
          value: 2_100,
          markPrice: 140,
          costBasis: 1_650,
        },
        { instrument: 'msft', symbol: 'MSFT', account: 'a', quantity: 5, sold: '2026-03-02', realizedPnl: 100 },
      ],
      transactions: TRADES,
      today: '2026-04-01',
    });
    expect(position.quantity).toBe(15);
    expect(position.value).toBe(2_100);
    expect(position.unrealized).toBe(450);
    expect(position.markPrice).toBe(140);
  });

  test('an instrument never traded has an empty position', ({ expect }) => {
    const position = buildPosition({
      instrument: { id: 'nvda', symbol: 'NVDA' },
      lots: [],
      transactions: TRADES,
      today: '2026-04-01',
    });
    expect(position.quantity).toBe(0);
    expect(position.value).toBeUndefined();
    expect(position.transactions).toEqual([]);
  });
});
