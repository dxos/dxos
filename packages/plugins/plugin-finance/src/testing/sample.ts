//
// Copyright 2026 DXOS.org
//

import * as Analytics from '../analytics/Analytics.ts';
import {
  type AccountInfo,
  type DashboardInput,
  type LotInfo,
  type TransactionInfo,
  type ValuationInfo,
} from '../dashboard/model.ts';

/** A fictional instrument of the sample portfolio. */
export type SampleInstrument = {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly exchange: string;
  readonly assetClass: string;
  readonly currency: string;
  /** Price on the first day. */
  readonly price: number;
  /** Mean daily log-return. */
  readonly drift: number;
  /** Daily volatility. */
  readonly volatility: number;
  /** Quarterly dividend per share, as a share of price. */
  readonly yield?: number;
};

/** Plain data for a portfolio with history: the dashboard's input plus the instruments its lots name. */
export type SamplePortfolio = DashboardInput & { readonly instruments: readonly SampleInstrument[] };

export const SAMPLE_INSTRUMENTS: readonly SampleInstrument[] = [
  {
    id: 'vti',
    symbol: 'VTI',
    name: 'Total Market ETF',
    exchange: 'NYSEARCA',
    assetClass: 'etf',
    currency: 'USD',
    price: 230,
    drift: 0.0005,
    volatility: 0.009,
    yield: 0.0035,
  },
  {
    id: 'aapl',
    symbol: 'AAPL',
    name: 'Apple Inc.',
    exchange: 'NASDAQ',
    assetClass: 'stock',
    currency: 'USD',
    price: 185,
    drift: 0.0004,
    volatility: 0.015,
    yield: 0.0012,
  },
  {
    id: 'msft',
    symbol: 'MSFT',
    name: 'Microsoft Corp.',
    exchange: 'NASDAQ',
    assetClass: 'stock',
    currency: 'USD',
    price: 375,
    drift: 0.0005,
    volatility: 0.014,
    yield: 0.0018,
  },
  {
    id: 'nvda',
    symbol: 'NVDA',
    name: 'NVIDIA Corp.',
    exchange: 'NASDAQ',
    assetClass: 'stock',
    currency: 'USD',
    price: 48,
    drift: 0.0016,
    volatility: 0.028,
  },
  {
    id: 'bnd',
    symbol: 'BND',
    name: 'Total Bond ETF',
    exchange: 'NASDAQ',
    assetClass: 'bond',
    currency: 'USD',
    price: 72,
    drift: 0.00005,
    volatility: 0.003,
    yield: 0.009,
  },
  {
    id: 'iwda',
    symbol: 'IWDA',
    name: 'MSCI World UCITS ETF',
    exchange: 'AEB',
    assetClass: 'etf',
    currency: 'EUR',
    price: 82,
    drift: 0.0004,
    volatility: 0.008,
  },
  {
    id: 'btc',
    symbol: 'BTC',
    name: 'Bitcoin',
    exchange: 'CRYPTO',
    assetClass: 'crypto',
    currency: 'USD',
    price: 42_000,
    drift: 0.0011,
    volatility: 0.03,
  },
  {
    id: 'sgov',
    symbol: 'SGOV',
    name: '0-3 Month Treasury ETF',
    exchange: 'NYSEARCA',
    assetClass: 'cash',
    currency: 'USD',
    price: 100,
    drift: 0.00013,
    volatility: 0.0002,
  },
];

export const SAMPLE_ACCOUNTS: readonly AccountInfo[] = [
  {
    id: 'brokerage',
    name: 'Brokerage',
    institution: 'Example Securities',
    kind: 'brokerage',
    number: '****4821',
    currency: 'USD',
  },
  {
    id: 'retirement',
    name: 'Retirement',
    institution: 'Example Pension Bank',
    kind: 'brokerage',
    number: '****0907',
    currency: 'EUR',
  },
  {
    id: 'checking',
    name: 'Checking',
    institution: 'Example Bank',
    kind: 'checking',
    number: '****1234',
    currency: 'USD',
  },
];

/** Where each instrument is bought, and the share of each month's contribution it gets. */
const PLAN: Record<string, readonly [instrument: string, share: number][]> = {
  brokerage: [
    ['vti', 0.35],
    ['aapl', 0.12],
    ['msft', 0.12],
    ['nvda', 0.1],
    ['bnd', 0.11],
    ['btc', 0.08],
    ['sgov', 0.12],
  ],
  retirement: [['iwda', 1]],
};

const EUR_USD = 1.08;

/** A small deterministic PRNG (mulberry32), so samples and screenshots are stable. */
const random = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let next = state;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
};

/** A standard normal draw (Box–Muller). */
const normal = (next: () => number) => Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next());

const round = (value: number, places = 2) => Math.round(value * 10 ** places) / 10 ** places;

const isWeekday = (date: string) => {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6;
};

type Holding = {
  quantity: number;
  cost: number;
  lots: { id: string; acquired: string; quantity: number; cost: number }[];
};

/**
 * A fictional portfolio from `start` to `today`: a USD brokerage account and a EUR retirement account funded monthly
 * and invested by a fixed plan, with dividends, fees, a rebalancing sale, a deposit drawn from checking, and a checking
 * account with salary and card spending. Daily valuations per account; open and closed lots.
 */
export const makeSamplePortfolio = ({
  start = '2024-01-02',
  today = '2026-11-30',
  seed = 7,
}: { start?: string; today?: string; seed?: number } = {}): SamplePortfolio => {
  const next = random(seed);
  const instruments = new Map(SAMPLE_INSTRUMENTS.map((instrument) => [instrument.id, instrument]));
  const prices = new Map(SAMPLE_INSTRUMENTS.map((instrument) => [instrument.id, instrument.price]));
  const fxOf = (currency: string) => (currency === 'EUR' ? EUR_USD : 1);

  const holdings = new Map<string, Map<string, Holding>>([
    ['brokerage', new Map()],
    ['retirement', new Map()],
  ]);
  const cash = new Map<string, number>([
    ['brokerage', 0],
    ['retirement', 0],
    ['checking', 4_000],
  ]);
  const transactions: TransactionInfo[] = [];
  const valuations: ValuationInfo[] = [];
  const closedLots: LotInfo[] = [];
  let sequence = 0;
  const id = (prefix: string) => `${prefix}-${++sequence}`;

  const record = (transaction: Omit<TransactionInfo, 'id'>) => {
    transactions.push({ id: id('tx'), ...transaction });
    if (transaction.account) {
      cash.set(transaction.account, (cash.get(transaction.account) ?? 0) + transaction.amount);
    }
  };

  const buy = (account: string, instrumentId: string, budget: number, date: string) => {
    const instrument = instruments.get(instrumentId);
    const price = prices.get(instrumentId);
    if (!instrument || price === undefined || budget <= 0) {
      return;
    }
    const quantity = round(budget / price, instrument.assetClass === 'crypto' ? 6 : 3);
    const cost = round(quantity * price);
    const commission = instrument.assetClass === 'crypto' ? round(cost * 0.002) : 1;
    record({
      date,
      kind: 'buy',
      amount: -(cost + commission),
      currency: instrument.currency,
      fxRate: fxOf(instrument.currency),
      account,
      symbol: instrument.symbol,
      quantity,
      price: round(price),
      commission,
      description: `Buy ${quantity} ${instrument.symbol}`,
    });
    const book = holdings.get(account);
    const holding = book?.get(instrumentId) ?? { quantity: 0, cost: 0, lots: [] };
    holding.quantity += quantity;
    holding.cost += cost;
    holding.lots.push({ id: id('lot'), acquired: date, quantity, cost });
    book?.set(instrumentId, holding);
  };

  const sell = (account: string, instrumentId: string, share: number, date: string) => {
    const instrument = instruments.get(instrumentId);
    const price = prices.get(instrumentId);
    const holding = holdings.get(account)?.get(instrumentId);
    if (!instrument || price === undefined || !holding) {
      return;
    }
    // FIFO: the oldest lots close first.
    let remaining = round(holding.quantity * share, 3);
    let proceedsTotal = 0;
    while (remaining > 0 && holding.lots.length > 0) {
      const lot = holding.lots[0];
      const quantity = Math.min(remaining, lot.quantity);
      const cost = round((lot.cost * quantity) / lot.quantity);
      const proceeds = round(quantity * price);
      closedLots.push({
        instrument: instrument.id,
        symbol: instrument.symbol,
        name: instrument.name,
        assetClass: instrument.assetClass,
        account,
        quantity,
        acquired: lot.acquired,
        sold: date,
        costBasis: cost,
        realizedPnl: round(proceeds - cost),
        currency: instrument.currency,
        fxRate: fxOf(instrument.currency),
      });
      lot.quantity = round(lot.quantity - quantity, 6);
      lot.cost = round(lot.cost - cost);
      if (lot.quantity <= 0) {
        holding.lots.shift();
      }
      holding.quantity = round(holding.quantity - quantity, 6);
      holding.cost = round(holding.cost - cost);
      proceedsTotal += proceeds;
      remaining = round(remaining - quantity, 6);
    }
    record({
      date,
      kind: 'sell',
      amount: round(proceedsTotal - 1),
      currency: instrument.currency,
      fxRate: fxOf(instrument.currency),
      account,
      symbol: instrument.symbol,
      quantity: round(holding.quantity * share, 3),
      price: round(price),
      commission: 1,
      description: `Rebalance: sell ${instrument.symbol}`,
    });
  };

  const merchants = ['Grocer & Co', 'Metro Transit', 'Corner Café', 'Electric Utility', 'Bookshop', 'Pharmacy'];

  for (const date of Analytics.dateRange(start, today)) {
    // Markets move on weekdays.
    if (isWeekday(date)) {
      for (const instrument of SAMPLE_INSTRUMENTS) {
        const price = prices.get(instrument.id) ?? instrument.price;
        prices.set(instrument.id, price * Math.exp(instrument.drift + instrument.volatility * normal(next)));
      }
    }

    const dayOfMonth = Number(date.slice(8, 10));
    const month = Number(date.slice(5, 7));

    // Checking: salary on the 1st, card spending through the month, the investment transfer on the 2nd.
    if (dayOfMonth === 1) {
      record({
        date,
        kind: 'deposit',
        amount: 7_500,
        currency: 'USD',
        account: 'checking',
        counterparty: 'Example Employer',
        description: 'Salary',
      });
    }
    if (dayOfMonth % 4 === 0) {
      const merchant = merchants[Math.floor(next() * merchants.length)];
      record({
        date,
        kind: 'payment',
        amount: -round(20 + next() * 180),
        currency: 'USD',
        account: 'checking',
        counterparty: merchant,
        description: `Card payment ${merchant}`,
      });
    }
    if (dayOfMonth === 2) {
      record({
        date,
        kind: 'transfer',
        amount: -2_500,
        currency: 'USD',
        account: 'checking',
        description: 'To Brokerage',
      });
      record({
        date,
        kind: 'deposit',
        amount: 2_500,
        currency: 'USD',
        account: 'brokerage',
        description: 'From Checking',
      });
      if (month % 3 === 1) {
        record({
          date,
          kind: 'deposit',
          amount: 1_500,
          currency: 'EUR',
          fxRate: EUR_USD,
          account: 'retirement',
          description: 'Quarterly contribution',
        });
      }
    }

    // Invest the month's cash a few days later.
    if (dayOfMonth === 5 && isWeekday(date)) {
      for (const [account, plan] of Object.entries(PLAN)) {
        const available = (cash.get(account) ?? 0) - (account === 'brokerage' ? 300 : 50);
        for (const [instrument, share] of plan) {
          buy(account, instrument, available * share, date);
        }
      }
    }
    if (dayOfMonth === 6 && month === 6 && date.startsWith('2025')) {
      sell('brokerage', 'nvda', 0.3, date);
    }

    // Quarterly dividends and a monthly custody fee.
    if (dayOfMonth === 15 && month % 3 === 0) {
      for (const [account, book] of holdings) {
        for (const [instrumentId, holding] of book) {
          const instrument = instruments.get(instrumentId);
          const price = prices.get(instrumentId);
          if (instrument?.yield && price !== undefined && holding.quantity > 0) {
            const gross = round(holding.quantity * price * instrument.yield);
            record({
              date,
              kind: 'dividend',
              amount: gross,
              currency: instrument.currency,
              fxRate: fxOf(instrument.currency),
              account,
              symbol: instrument.symbol,
              description: `${instrument.symbol} dividend`,
            });
            record({
              date,
              kind: 'tax',
              amount: -round(gross * 0.15),
              currency: instrument.currency,
              fxRate: fxOf(instrument.currency),
              account,
              symbol: instrument.symbol,
              description: `${instrument.symbol} withholding tax`,
            });
          }
        }
      }
    }
    if (dayOfMonth === 28) {
      record({ date, kind: 'fee', amount: -3, currency: 'USD', account: 'brokerage', description: 'Custody fee' });
      record({
        date,
        kind: 'interest',
        amount: round(Math.max(0, cash.get('brokerage') ?? 0) * 0.004),
        currency: 'USD',
        account: 'brokerage',
        description: 'Cash interest',
      });
    }

    // End-of-day valuation per account, in the account's currency.
    for (const account of SAMPLE_ACCOUNTS) {
      const book = holdings.get(account.id);
      const invested = book
        ? [...book.entries()].reduce((total, [instrumentId, holding]) => {
            const instrument = instruments.get(instrumentId);
            const price = prices.get(instrumentId) ?? 0;
            const inAccountCurrency =
              (price * holding.quantity * fxOf(instrument?.currency ?? 'USD')) / fxOf(account.currency ?? 'USD');
            return total + inAccountCurrency;
          }, 0)
        : 0;
      const balance = cash.get(account.id) ?? 0;
      valuations.push({
        date,
        account: account.id,
        total: round(invested + balance),
        cash: round(balance),
        currency: account.currency ?? 'USD',
      });
    }
  }

  const openLots: LotInfo[] = [...holdings.entries()].flatMap(([account, book]) =>
    [...book.entries()].flatMap(([instrumentId, holding]) => {
      const instrument = instruments.get(instrumentId);
      const price = prices.get(instrumentId) ?? 0;
      return instrument
        ? holding.lots.map((lot) => ({
            instrument: instrument.id,
            symbol: instrument.symbol,
            name: instrument.name,
            assetClass: instrument.assetClass,
            account,
            quantity: lot.quantity,
            markPrice: round(price),
            value: round(lot.quantity * price),
            costBasis: lot.cost,
            unrealizedPnl: round(lot.quantity * price - lot.cost),
            currency: instrument.currency,
            fxRate: fxOf(instrument.currency),
            acquired: lot.acquired,
          }))
        : [];
    }),
  );

  return {
    baseCurrency: 'USD',
    accounts: SAMPLE_ACCOUNTS,
    instruments: SAMPLE_INSTRUMENTS,
    lots: [...openLots, ...closedLots],
    transactions,
    valuations,
    today,
  };
};
