//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Analytics from '../analytics/Analytics.ts';
import { makeSamplePortfolio } from '../testing/sample.ts';
import {
  type DashboardInput,
  DEFAULT_VIEW,
  type LotInfo,
  type PriceInput,
  type TransactionInfo,
  buildDashboard,
  byPriority,
  inferArrivals,
  lotsFromTransactions,
  navFromPrices,
  navPointsOf,
  positionsOf,
  rebaseOnReports,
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
    // 1,200 PLN at 0.30 on the 5th; the 6th is that report plus the ledger's change since, which is none.
    expect(values[3]).toBeCloseTo(360);
    expect(values[4]).toBeCloseTo(360);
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

describe('rebasing on reports', () => {
  test('a day after a report is the report plus what the ledger changed since', ({ expect }) => {
    const computed = [
      { date: '2026-01-01', account: 'ibkr', total: 100, cash: 100 },
      { date: '2026-01-02', account: 'ibkr', total: 110, cash: 100 },
      { date: '2026-01-03', account: 'ibkr', total: 125, cash: 90 },
      { date: '2026-01-03', account: 'other', total: 7, cash: 7 },
    ];
    // The broker reports far more than the ledger implies: shares came in from another broker.
    const reported = [{ date: '2026-01-02', account: 'ibkr', total: 1_000, cash: 20 }];
    expect(rebaseOnReports(computed, reported)).toEqual([
      { date: '2026-01-01', account: 'ibkr', total: 100, cash: 100 },
      { date: '2026-01-02', account: 'ibkr', total: 1_000, cash: 20 },
      { date: '2026-01-03', account: 'ibkr', total: 1_015, cash: 10 },
      { date: '2026-01-03', account: 'other', total: 7, cash: 7 },
    ]);
  });

  test('the value does not collapse to the replay the day after a report', ({ expect }) => {
    const transactions: TransactionInfo[] = [
      { id: '1', date: '2026-01-02', kind: 'deposit', amount: 1_000, currency: 'USD', account: 'ibkr' },
      {
        id: '2',
        date: '2026-01-02',
        kind: 'buy',
        amount: -1_000,
        currency: 'USD',
        account: 'ibkr',
        instrument: 'acme',
        symbol: 'ACME',
        quantity: 10,
        price: 100,
      },
    ];
    const prices: PriceInput = {
      closes: new Map([
        [
          'acme',
          [
            { date: '2026-01-02', close: 100 },
            { date: '2026-01-06', close: 110 },
          ],
        ],
      ]),
      currencies: new Map([['acme', 'USD']]),
      fx: new Map(),
    };
    const points = navPointsOf({
      reported: [{ date: '2026-01-05', account: 'ibkr', total: 220_000, cash: 2_400 }],
      storedComputed: [],
      transactions,
      lots: [{ instrument: 'acme', symbol: 'ACME', account: 'ibkr', quantity: 2_000, value: 217_600, currency: 'USD' }],
      storedAccounts: new Set(['ibkr']),
      prices,
      base: 'USD',
      today: '2026-01-06',
      toBase: (amount) => amount,
    });
    const on = (date: string) => points.find((point) => point.date === date && point.account === 'ibkr')?.total;
    expect(on('2026-01-04')).toBe(1_000);
    expect(on('2026-01-05')).toBe(220_000);
    // The ledger's ten shares gained 100; the report already holds everything the ledger does not know of.
    expect(on('2026-01-06')).toBe(220_100);
  });

  test('an account with lots and no reported valuation is worth its lots plus its replayed cash today', ({
    expect,
  }) => {
    const points = navPointsOf({
      reported: [],
      storedComputed: [],
      transactions: [{ id: '1', date: '2026-01-02', kind: 'deposit', amount: 500, currency: 'USD', account: 'a' }],
      lots: [{ instrument: 'acme', symbol: 'ACME', account: 'a', quantity: 10, value: 3_000, currency: 'USD' }],
      storedAccounts: new Set(['a']),
      prices: { closes: new Map([['acme', [{ date: '2026-01-02', close: 1 }]]]), currencies: new Map(), fx: new Map() },
      base: 'USD',
      today: '2026-01-03',
      toBase: (amount) => amount,
    });
    expect(points.find((point) => point.date === '2026-01-03')).toEqual({
      date: '2026-01-03',
      account: 'a',
      total: 3_500,
      cash: 500,
    });
  });
});

describe('in-kind transfers', () => {
  const acme = { instrument: 'acme', symbol: 'ACME', currency: 'USD' };
  // Ten shares bought at broker A, then moved to broker B with no cash.
  const transactions: TransactionInfo[] = [
    { id: '1', date: '2026-01-02', kind: 'deposit', amount: 1_000, currency: 'USD', account: 'a' },
    { ...acme, id: '2', date: '2026-01-02', kind: 'buy', amount: -1_000, account: 'a', quantity: 10, price: 100 },
    { ...acme, id: '3', date: '2026-01-05', kind: 'withdrawal', amount: 0, account: 'a', quantity: -10 },
    { ...acme, id: '4', date: '2026-01-05', kind: 'deposit', amount: 0, account: 'b', quantity: 10, price: 100 },
  ];
  const prices: PriceInput = {
    closes: new Map([['acme', [{ date: '2026-01-02', close: 120 }]]]),
    currencies: new Map([['acme', 'USD']]),
    fx: new Map(),
  };

  test('the sender holds nothing, the receiver holds the shares at their cost basis', ({ expect }) => {
    expect(lotsFromTransactions(transactions)).toMatchObject([
      { account: 'b', symbol: 'ACME', quantity: 10, costBasis: 1_000, markPrice: 100, value: 1_000 },
    ]);
    // A partial transfer takes its share of the cost with it.
    const partial = transactions.map((transaction) =>
      transaction.quantity === undefined || transaction.kind === 'buy'
        ? transaction
        : { ...transaction, quantity: transaction.quantity * 0.4 },
    );
    expect(lotsFromTransactions(partial)).toMatchObject([
      { account: 'a', quantity: 6, costBasis: 600 },
      { account: 'b', quantity: 4, costBasis: 400 },
    ]);
  });

  test('the portfolio total is unchanged on the transfer day, with and without cached prices', ({ expect }) => {
    const totals = (points: readonly { date: string; account: string; total: number }[], date: string) =>
      Object.fromEntries(points.filter((point) => point.date === date).map((point) => [point.account, point.total]));
    const priced = navFromPrices(transactions, prices, 'USD', '2026-01-05');
    expect(totals(priced, '2026-01-04')).toEqual({ a: 1_200 });
    expect(totals(priced, '2026-01-05')).toEqual({ a: 0, b: 1_200 });

    const model = buildDashboard(
      {
        baseCurrency: 'USD',
        accounts: [
          { id: 'a', name: 'A', institution: 'A', kind: 'brokerage' },
          { id: 'b', name: 'B', institution: 'B', kind: 'brokerage' },
        ],
        lots: [],
        transactions,
        valuations: [],
        today: '2026-01-05',
      },
      { ...DEFAULT_VIEW, range: 'all' },
    );
    expect(model.holdings).toMatchObject([{ symbol: 'ACME', quantity: 10, value: 1_000 }]);
    expect(model.hero.value).toBe(1_000);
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

describe('positionsOf', () => {
  const buy = (account: string, symbol: string): TransactionInfo => ({
    id: `${account}-${symbol}`,
    date: '2026-01-02',
    kind: 'buy',
    amount: -1_000,
    currency: 'USD',
    account,
    instrument: symbol.toLowerCase(),
    symbol,
    quantity: 10,
    price: 100,
  });
  const lot = (account: string | undefined): LotInfo => ({
    instrument: 'acme',
    symbol: 'ACME',
    account,
    quantity: 5,
    value: 600,
    currency: 'USD',
  });

  test('an account without lots shows what its trades imply beside the stored lots of another', ({ expect }) => {
    const positions = positionsOf(
      [lot('synced')],
      [buy('synced', 'ACME'), buy('statement', 'MSFT')],
      undefined,
      'USD',
      '2026-01-03',
    );
    // The synced account's own trade is not replayed on top of its lots.
    expect(positions.map(({ account, symbol, quantity }) => ({ account, symbol, quantity }))).toEqual([
      { account: 'synced', symbol: 'ACME', quantity: 5 },
      { account: 'statement', symbol: 'MSFT', quantity: 10 },
    ]);
  });

  test('lots that name no account stand for the whole portfolio', ({ expect }) => {
    expect(positionsOf([lot(undefined)], [buy('statement', 'MSFT')], undefined, 'USD', '2026-01-03')).toHaveLength(1);
  });

  test('a stored lot with no value of its own is valued at the cached close; one with a value keeps it', ({
    expect,
  }) => {
    const prices: PriceInput = {
      closes: new Map([
        ['btc', [{ date: '2026-01-02', close: 90_000 }]],
        ['acme', [{ date: '2026-01-02', close: 200 }]],
      ]),
      currencies: new Map([
        ['btc', 'USD'],
        ['acme', 'USD'],
      ]),
      fx: new Map(),
    };
    const balance: LotInfo = { instrument: 'btc', symbol: 'BTC', account: 'wallet', quantity: 0.5, currency: 'USD' };
    const positions = positionsOf([balance, lot('broker')], [], prices, 'USD', '2026-01-03');
    expect(positions.map(({ symbol, value }) => ({ symbol, value }))).toEqual([
      { symbol: 'BTC', value: 45_000 },
      { symbol: 'ACME', value: 600 },
    ]);
  });
});

describe('inferArrivals', () => {
  const departure: TransactionInfo = {
    id: 'out',
    date: '2026-02-11',
    kind: 'withdrawal',
    amount: 0,
    currency: 'USD',
    account: 'sender',
    instrument: 'acme-by-ticker',
    symbol: 'ACME',
    quantity: -100,
  };
  const held = (account: string): LotInfo => ({
    instrument: 'acme-by-broker',
    symbol: 'ACME',
    account,
    quantity: 120,
    value: 12_000,
    currency: 'USD',
  });

  test('adds the arriving half to the one account that holds lots of the symbol', ({ expect }) => {
    expect(inferArrivals([departure], [held('receiver')])).toEqual([
      departure,
      {
        id: 'out:arrival',
        date: '2026-02-11',
        kind: 'deposit',
        amount: 0,
        currency: 'USD',
        account: 'receiver',
        instrument: 'acme-by-broker',
        symbol: 'ACME',
        quantity: 100,
      },
    ]);
  });

  test('adds nothing when the arrival is recorded, or when no single account could have received it', ({ expect }) => {
    const arrival: TransactionInfo = { ...departure, id: 'in', kind: 'deposit', account: 'receiver', quantity: 100 };
    expect(inferArrivals([departure, arrival], [held('receiver')])).toHaveLength(2);
    expect(inferArrivals([departure], [])).toHaveLength(1);
    expect(inferArrivals([departure], [held('receiver'), held('another')])).toHaveLength(1);
    expect(inferArrivals([departure], [held('sender')])).toHaveLength(1);
  });

  test('a transfer only the sender recorded does not move the portfolio total', ({ expect }) => {
    const closes = [
      { date: '2026-02-01', close: 100 },
      { date: '2026-02-12', close: 100 },
    ];
    const points = navPointsOf({
      reported: [{ date: '2026-03-01', account: 'receiver', total: 12_000, cash: 0 }],
      storedComputed: [],
      transactions: [
        {
          id: 'buy',
          date: '2026-02-01',
          kind: 'buy',
          amount: -10_000,
          currency: 'USD',
          account: 'sender',
          instrument: 'acme-by-ticker',
          symbol: 'ACME',
          quantity: 100,
          price: 100,
        },
        { id: 'cash', date: '2026-02-01', kind: 'deposit', amount: 10_000, currency: 'USD', account: 'sender' },
        departure,
      ],
      lots: [held('receiver')],
      storedAccounts: new Set(['receiver']),
      prices: {
        closes: new Map([
          ['acme-by-ticker', closes],
          ['acme-by-broker', closes],
        ]),
        currencies: new Map(),
        fx: new Map(),
      },
      base: 'USD',
      today: '2026-02-12',
      toBase: (amount) => amount,
    });
    const total = (date: string) => Analytics.navWalk(points, { until: date }).find((day) => day.date === date)?.total;
    expect(total('2026-02-10')).toBe(10_000);
    expect(total('2026-02-11')).toBe(10_000);
  });
});
