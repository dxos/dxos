//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { makeSamplePortfolio } from '../testing/sample.ts';
import {
  type DashboardInput,
  DEFAULT_VIEW,
  type PriceInput,
  type TransactionInfo,
  buildDashboard,
  byPriority,
  navFromPrices,
} from './model.ts';

describe('buildDashboard', () => {
  const sample = makeSamplePortfolio();

  test('default view leaves the bank account out and fills every panel', ({ expect }) => {
    const model = buildDashboard(sample, DEFAULT_VIEW);
    expect(model.accountOptions.map((option) => [option.id, option.selected])).toEqual([
      ['brokerage', true],
      ['retirement', true],
      ['checking', false],
    ]);
    expect(model.filtered).toBe(false);
    expect(model.hero.value).toBeGreaterThan(50_000);
    expect(model.hero.equity + model.hero.cash).toBeCloseTo(model.hero.value);
    expect(model.hero.mwr).toBeDefined();
    expect(model.chart.rows.length).toBeGreaterThan(300);
    expect(model.chart.rows[0].deposits).toBeDefined();
    expect(model.holdings.map((row) => row.symbol)).toContain('IWDA');
    expect(model.holdings.reduce((total, row) => total + row.weight, 0)).toBeCloseTo(1);
    expect(model.composition.map((slice) => slice.group)).toEqual(
      expect.arrayContaining(['etf', 'stock', 'bond', 'crypto', 'cash']),
    );
    expect(model.cashAndPnl.find((figure) => figure.id === 'dividends')?.value).toBeGreaterThan(0);
    expect(model.cashAndPnl.find((figure) => figure.id === 'realized')?.value).not.toBe(0);
    expect(model.quarters.length).toBeGreaterThan(8);
    expect(model.ledger.every((row) => row.account !== 'Checking')).toBe(true);
  });

  test('account filter narrows every panel and drops MWR', ({ expect }) => {
    const all = buildDashboard(sample, DEFAULT_VIEW);
    const retirement = buildDashboard(sample, { ...DEFAULT_VIEW, accounts: new Set(['retirement']) });
    expect(retirement.filtered).toBe(true);
    expect(retirement.hero.value).toBeLessThan(all.hero.value);
    expect(retirement.hero.mwr).toBeUndefined();
    expect(retirement.holdings.map((row) => row.symbol)).toEqual(['IWDA']);
    expect(new Set(retirement.ledger.map((row) => row.account))).toEqual(new Set(['Retirement']));
  });

  test('asset-class filter narrows holdings, composition and the hero value', ({ expect }) => {
    const stocks = buildDashboard(sample, { ...DEFAULT_VIEW, classes: new Set(['stock']) });
    expect(stocks.holdings.map((row) => row.symbol).sort()).toEqual(['AAPL', 'MSFT', 'NVDA']);
    expect(stocks.composition.map((slice) => slice.group)).toEqual(['stock']);
    expect(stocks.hero.cash).toBe(0);
    expect(stocks.hero.value).toBeCloseTo(stocks.holdings.reduce((total, row) => total + row.value, 0));
  });

  test('ledger tabs and composition groups', ({ expect }) => {
    const trades = buildDashboard(sample, { ...DEFAULT_VIEW, ledger: 'trades', composition: 'currency' });
    expect(new Set(trades.ledger.map((row) => row.kind))).toEqual(new Set(['buy', 'sell']));
    expect(trades.composition.map((slice) => slice.group).sort()).toEqual(['EUR', 'USD']);
    const twr = buildDashboard(sample, { ...DEFAULT_VIEW, mode: 'twr', range: 'ytd' });
    expect(twr.chart.start).toBe('2026-01-01');
    expect(twr.chart.rows[0].portfolio).toBe(0);
  });

  test('weekly valuations give about the same time-weighted return as daily ones', ({ expect }) => {
    const daily = buildDashboard(sample, { ...DEFAULT_VIEW, range: 'all' });
    const weekly = buildDashboard(
      {
        ...sample,
        valuations: sample.valuations.filter((valuation) => new Date(`${valuation.date}T00:00:00Z`).getUTCDay() === 5),
      },
      { ...DEFAULT_VIEW, range: 'all' },
    );
    const twr = (model: typeof daily) => model.returns.find((figure) => figure.id === 'twr')?.value ?? Number.NaN;
    expect(twr(daily)).toBeGreaterThan(0);
    expect(Math.abs(twr(weekly) - twr(daily))).toBeLessThan(0.05);
  });

  test('a portfolio with no valuations is valued from its holdings and the cash its ledger leaves', ({ expect }) => {
    const model = buildDashboard({ ...sample, valuations: [] }, DEFAULT_VIEW);
    const holdings = model.holdings.reduce((total, row) => total + row.value, 0);
    expect(model.hero.cash).not.toBe(0);
    expect(model.hero.value).toBeCloseTo(holdings + model.hero.cash);
  });

  test('a portfolio recorded from a statement derives positions and cash from its trades', ({ expect }) => {
    const transactions: TransactionInfo[] = [
      { id: '1', date: '2026-11-03', kind: 'deposit', amount: 10_000, currency: 'USD', account: 'a' },
      {
        id: '2',
        date: '2026-11-04',
        kind: 'buy',
        amount: -4_501,
        currency: 'USD',
        account: 'a',
        symbol: 'MSFT',
        quantity: 10,
        price: 450,
        commission: 1,
      },
      {
        id: '3',
        date: '2026-11-10',
        kind: 'buy',
        amount: -2_401,
        currency: 'USD',
        account: 'a',
        symbol: 'MSFT',
        quantity: 5,
        price: 480,
        commission: 1,
      },
      {
        id: '4',
        date: '2026-11-20',
        kind: 'sell',
        amount: 2_399,
        currency: 'USD',
        account: 'a',
        symbol: 'MSFT',
        quantity: 5,
        price: 480,
        commission: 1,
      },
    ];
    const model = buildDashboard(
      {
        baseCurrency: 'USD',
        accounts: [{ id: 'a', name: 'Brokerage', institution: 'Example Securities', kind: 'brokerage' }],
        lots: [],
        transactions,
        valuations: [],
        today: '2026-11-30',
      },
      DEFAULT_VIEW,
    );
    const [msft] = model.holdings;
    expect(msft).toMatchObject({ symbol: 'MSFT', quantity: 10, value: 4_800 });
    expect(msft.cost).toBeCloseTo(4_600);
    // Cash: 10,000 − 4,501 − 2,401 + 2,399.
    expect(model.hero.cash).toBeCloseTo(5_497);
    expect(model.hero.value).toBeCloseTo(10_297);
    expect(model.hero.pnl).toBeCloseTo(297);
  });

  test('a portfolio with only transactions charts the value its ledger implies over time', ({ expect }) => {
    const transactions: TransactionInfo[] = [
      { id: '1', date: '2026-03-02', kind: 'deposit', amount: 1_000, currency: 'USD', account: 'a' },
      {
        id: '2',
        date: '2026-03-03',
        kind: 'buy',
        amount: -500,
        currency: 'USD',
        account: 'a',
        symbol: 'AMZN',
        quantity: 1,
        price: 500,
      },
      // A 20-for-1 split: 19 shares arrive and no cash moves.
      {
        id: '3',
        date: '2026-06-06',
        kind: 'other',
        amount: 0,
        currency: 'USD',
        account: 'a',
        symbol: 'AMZN',
        quantity: 19,
      },
      { id: '4', date: '2026-09-01', kind: 'deposit', amount: 200, currency: 'USD', account: 'a' },
    ];
    const model = buildDashboard(
      {
        baseCurrency: 'USD',
        accounts: [{ id: 'a', name: 'Brokerage', institution: 'Example Securities', kind: 'brokerage' }],
        lots: [],
        transactions,
        valuations: [],
        today: '2026-11-30',
      },
      { ...DEFAULT_VIEW, range: 'all' },
    );

    const [amzn] = model.holdings;
    expect(amzn).toMatchObject({ symbol: 'AMZN', quantity: 20, value: 500 });
    expect(model.hero.value).toBeCloseTo(1_200);
    // One row per day from the first deposit to today, not a single point.
    expect(model.chart.start).toBe('2026-03-02');
    expect(model.chart.rows.length).toBeGreaterThan(200);
  });

  test('a holding with no price is unpriced rather than worth nothing', ({ expect }) => {
    const transactions: TransactionInfo[] = [
      { id: '1', date: '2026-03-02', kind: 'deposit', amount: 1_000, currency: 'USD', account: 'a' },
      // Tokens received with no cash and no price, as an airdrop is recorded.
      {
        id: '2',
        date: '2026-03-03',
        kind: 'other',
        amount: 0,
        currency: 'USD',
        account: 'a',
        symbol: 'WLD',
        quantity: 40,
      },
    ];
    const input: DashboardInput = {
      baseCurrency: 'USD',
      accounts: [{ id: 'a', name: 'Wallet', institution: 'Example Exchange', kind: 'brokerage' }],
      lots: [],
      transactions,
      valuations: [],
      today: '2026-03-10',
    };
    const unpriced = buildDashboard(input, DEFAULT_VIEW);
    expect(unpriced.holdings).toMatchObject([{ symbol: 'WLD', quantity: 40, unpriced: true, value: 0 }]);
    expect(unpriced.holdings[0].lastPrice).toBeUndefined();
    expect(unpriced.hero.unpriced).toBe(1);

    const prices: PriceInput = {
      closes: new Map([['WLD', [{ date: '2026-03-09', close: 2 }]]]),
      currencies: new Map([['WLD', 'USD']]),
      fx: new Map(),
    };
    const priced = buildDashboard({ ...input, prices }, DEFAULT_VIEW);
    expect(priced.holdings).toMatchObject([{ symbol: 'WLD', unpriced: false, value: 80, lastPrice: 2 }]);
    expect(priced.hero.unpriced).toBe(0);
  });
});

describe('valuing from cached prices', () => {
  // A złoty account in a dollar portfolio: 1,000 PLN in, 10 CD Projekt bought at 50 PLN.
  const transactions: TransactionInfo[] = [
    { id: '1', date: '2026-01-02', kind: 'deposit', amount: 1_000, currency: 'PLN', account: 'xtb' },
    {
      id: '2',
      date: '2026-01-02',
      kind: 'buy',
      amount: -500,
      currency: 'PLN',
      account: 'xtb',
      instrument: 'cdr',
      symbol: 'CDR',
      quantity: 10,
      price: 50,
    },
  ];
  const prices: PriceInput = {
    // Keyed by instrument id, so the listing's provider symbol (`CDR.WA`) never has to match the row's (`CDR`).
    closes: new Map([
      [
        'cdr',
        [
          { date: '2026-01-02', close: 50 },
          { date: '2026-01-05', close: 60 },
        ],
      ],
    ]),
    currencies: new Map([['cdr', 'PLN']]),
    fx: new Map([
      [
        'PLNUSD=X',
        [
          { date: '2026-01-02', close: 0.25 },
          { date: '2026-01-05', close: 0.3 },
        ],
      ],
    ]),
  };
  const input: DashboardInput = {
    baseCurrency: 'USD',
    accounts: [{ id: 'xtb', name: 'XTB', institution: 'XTB', kind: 'brokerage', currency: 'PLN' }],
    lots: [],
    transactions,
    valuations: [],
    today: '2026-01-06',
    prices,
  };

  test("every day is the ledger's cash and shares at that day's close and FX rate", ({ expect }) => {
    const points = navFromPrices(transactions, prices, 'USD', '2026-01-06');
    expect(points.map(({ date, total, cash }) => ({ date, total, cash }))).toEqual([
      // 500 PLN cash and 10 × 50 PLN of shares, at 0.25.
      { date: '2026-01-02', total: 250, cash: 125 },
      { date: '2026-01-03', total: 250, cash: 125 },
      { date: '2026-01-04', total: 250, cash: 125 },
      // 500 PLN cash and 10 × 60 PLN of shares, at 0.30.
      { date: '2026-01-05', total: 330, cash: 150 },
      { date: '2026-01-06', total: 330, cash: 150 },
    ]);
  });

  test('zero-cash deposits, withdrawals and fees move the holding they name', ({ expect }) => {
    const btc = { account: 'wallet', instrument: 'btc', symbol: 'BTC', amount: 0, currency: 'USD' };
    const inKind: TransactionInfo[] = [
      { ...btc, id: 'a', date: '2026-01-02', kind: 'deposit', quantity: 2 },
      { ...btc, id: 'b', date: '2026-01-05', kind: 'withdrawal', quantity: -0.5 },
      { ...btc, id: 'c', date: '2026-01-05', kind: 'fee', quantity: -0.5 },
    ];
    const btcPrices: PriceInput = {
      closes: new Map([['btc', [{ date: '2026-01-02', close: 100 }]]]),
      currencies: new Map([['btc', 'USD']]),
      fx: new Map(),
    };
    const points = navFromPrices(inKind, btcPrices, 'USD', '2026-01-05');
    expect(points.map(({ date, total, cash }) => ({ date, total, cash }))).toEqual([
      { date: '2026-01-02', total: 200, cash: 0 },
      { date: '2026-01-03', total: 200, cash: 0 },
      { date: '2026-01-04', total: 200, cash: 0 },
      { date: '2026-01-05', total: 100, cash: 0 },
    ]);
  });

  test('a position with no cached close is marked at its last trade price', ({ expect }) => {
    const points = navFromPrices(transactions, { ...prices, closes: new Map(), fx: new Map() }, 'USD', '2026-01-02', {
      PLN: 0.2,
    });
    expect(points).toEqual([{ date: '2026-01-02', account: 'xtb', total: 200, cash: 100 }]);
  });

  test('the dashboard values holdings and the hero from the cache, in the base currency', ({ expect }) => {
    const model = buildDashboard(input, { ...DEFAULT_VIEW, range: 'all' });
    const [cdr] = model.holdings;
    expect(cdr).toMatchObject({ symbol: 'CDR', lastPrice: 60, currency: 'PLN' });
    expect(cdr.value).toBeCloseTo(180);
    expect(cdr.unrealizedPnl).toBeCloseTo(30);
    expect(model.hero.value).toBeCloseTo(330);
    expect(model.chart.rows.length).toBe(5);
    expect(model.rates.PLN).toBe(0.3);
  });

  test('a reported valuation wins over the computed value of its day', ({ expect }) => {
    const model = buildDashboard(
      { ...input, valuations: [{ date: '2026-01-05', account: 'xtb', total: 1_200, currency: 'PLN' }] },
      { ...DEFAULT_VIEW, range: 'all' },
    );
    const values = model.chart.rows.map((row) => row.portfolio);
    // 1,200 PLN at 0.30 on the 5th; the 6th is computed again.
    expect(values[3]).toBeCloseTo(360);
    expect(values[4]).toBeCloseTo(330);
  });

  test('a stored computed valuation ranks below the ledger at cached prices', ({ expect }) => {
    const model = buildDashboard(
      {
        ...input,
        valuations: [{ date: '2026-01-05', account: 'xtb', total: 9_999, currency: 'PLN', source: 'computed' }],
      },
      { ...DEFAULT_VIEW, range: 'all' },
    );
    expect(model.chart.rows.map((row) => row.portfolio)[3]).toBeCloseTo(330);
  });

  test('without prices, a reported valuation wins over a computed one of the same day', ({ expect }) => {
    const model = buildDashboard(
      {
        ...input,
        prices: undefined,
        valuations: [
          { date: '2026-01-05', account: 'xtb', total: 100, currency: 'USD', source: 'computed' },
          { date: '2026-01-05', account: 'xtb', total: 200, currency: 'USD' },
          { date: '2026-01-06', account: 'xtb', total: 300, currency: 'USD', source: 'computed' },
        ],
      },
      { ...DEFAULT_VIEW, range: 'all' },
    );
    expect(model.chart.rows.map((row) => row.portfolio)).toEqual([200, 300]);
  });
});

describe('byPriority', () => {
  test('keeps a point only when no earlier source values its account and day', ({ expect }) => {
    const points = byPriority(
      [{ date: '2026-01-05', account: 'a', total: 1 }],
      [
        { date: '2026-01-05T00:00:00Z', account: 'a', total: 2 },
        { date: '2026-01-05', account: 'b', total: 3 },
        { date: '2026-01-06', account: 'a', total: 4 },
      ],
    );
    expect(points.map((point) => point.total)).toEqual([1, 3, 4]);
  });
});
