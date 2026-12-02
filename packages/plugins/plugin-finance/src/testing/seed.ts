//
// Copyright 2026 DXOS.org
//

import { type Database, Obj, Ref } from '@dxos/echo';

import { Finance } from '#types';

import { type SamplePortfolio, makeSamplePortfolio } from './sample.ts';

/** Foreign-key source of the sample portfolio's objects. */
const SAMPLE_SOURCE = 'example.com';

/**
 * Writes a sample portfolio into a space as Finance objects: the portfolio, its accounts and lots as children,
 * instruments keyed by ticker, and transactions and valuations in the portfolio's feed. Returns the portfolio.
 */
export const seedSamplePortfolio = async (
  db: Database.Database,
  sample: SamplePortfolio = makeSamplePortfolio(),
  { name = 'Sample portfolio' }: { name?: string } = {},
): Promise<Finance.Portfolio> => {
  const portfolio = db.add(Finance.makePortfolio({ name, baseCurrency: sample.baseCurrency }));
  const feed = await portfolio.feed.load();

  const accounts = new Map(
    sample.accounts.map((account) => [
      account.id,
      db.add(
        Obj.make(Finance.Account, {
          [Obj.Meta]: { keys: [{ source: SAMPLE_SOURCE, id: account.id }] },
          [Obj.Parent]: portfolio,
          name: account.name,
          institution: account.institution,
          kind: Finance.AccountKind.literals.find((literal) => literal === account.kind),
          ...(account.number ? { number: account.number } : {}),
          ...(account.currency ? { currency: account.currency } : {}),
        }),
      ),
    ]),
  );

  const instruments = new Map(
    sample.instruments.map((instrument) => [
      instrument.id,
      db.add(
        Finance.makeInstrument({
          keys: [
            { source: Finance.tickerSource(instrument.exchange), id: instrument.symbol },
            { source: Finance.TRADINGVIEW_SOURCE, id: `${instrument.exchange}:${instrument.symbol}` },
          ],
          name: instrument.name,
          symbol: instrument.symbol,
          exchange: instrument.exchange,
          currency: instrument.currency,
          assetClass: Finance.AssetClass.literals.find((literal) => literal === instrument.assetClass),
        }),
      ),
    ]),
  );

  const accountRef = (id: string | undefined) => {
    const account = id ? accounts.get(id) : undefined;
    return account ? { account: Ref.make(account) } : {};
  };

  for (const lot of sample.lots) {
    const instrument = instruments.get(lot.instrument);
    if (!instrument) {
      continue;
    }
    db.add(
      Obj.make(Finance.Lot, {
        [Obj.Parent]: portfolio,
        portfolio: Ref.make(portfolio),
        ...accountRef(lot.account),
        instrument: Ref.make(instrument),
        symbol: lot.symbol,
        quantity: lot.quantity,
        acquired: lot.acquired,
        sold: lot.sold,
        costBasis: lot.costBasis,
        markPrice: lot.markPrice,
        value: lot.value,
        unrealizedPnl: lot.unrealizedPnl,
        realizedPnl: lot.realizedPnl,
        currency: lot.currency,
        fxRate: lot.fxRate,
      }),
    );
  }

  const transactions = sample.transactions.map((transaction) => {
    const kind = Finance.TransactionKind.literals.find((literal) => literal === transaction.kind) ?? 'other';
    const instrument = instrumentIdOf(sample, transaction.symbol);
    const instrumentObject = instrument ? instruments.get(instrument) : undefined;
    return Finance.makeTransaction({
      key: { source: SAMPLE_SOURCE, id: transaction.id },
      kind,
      date: transaction.date,
      amount: transaction.amount,
      currency: transaction.currency,
      ...accountRef(transaction.account),
      ...(instrumentObject ? { instrument: Ref.make(instrumentObject) } : {}),
      symbol: transaction.symbol,
      quantity: transaction.quantity,
      price: transaction.price,
      commission: transaction.commission,
      counterparty: transaction.counterparty,
      description: transaction.description,
      fxRate: transaction.fxRate,
    });
  });

  const valuations = sample.valuations.map((valuation) =>
    Obj.make(Finance.Valuation, {
      [Obj.Meta]: { keys: [{ source: SAMPLE_SOURCE, id: `nav/${valuation.account}/${valuation.date}` }] },
      ...accountRef(valuation.account),
      date: valuation.date,
      currency: valuation.currency,
      total: valuation.total,
      cash: valuation.cash,
    }),
  );

  for (const batch of chunks([...transactions, ...valuations], 500)) {
    await db.appendToFeed(feed, batch);
  }
  await db.flush();
  return portfolio;
};

const instrumentIdOf = (sample: SamplePortfolio, symbol: string | undefined): string | undefined =>
  symbol ? sample.instruments.find((instrument) => instrument.symbol === symbol)?.id : undefined;

const chunks = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
