//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';
import * as Ledger from '@dxos/plugin-finance/Ledger';

import { type Ibkr, type IbkrOperation } from '#types';

import { IBKR_INSTITUTION, IBKR_SOURCE } from '../constants.ts';
import {
  parseCash,
  parseCashTransactions,
  parseClosedLots,
  parseEquitySummary,
  parseOpenLots,
  parsePositions,
  parseStatements,
  parseTrades,
} from '../services/index.ts';

/** The fields that identify an instrument on any Flex row. */
type InstrumentRow = Pick<
  Ibkr.Position,
  'symbol' | 'conid' | 'isin' | 'listingExchange' | 'assetCategory' | 'subCategory' | 'description' | 'currency'
>;

/**
 * Materializes one Flex report into the portfolio's finance objects: an `Account` per Flex account, an `Instrument`
 * per security, `Lot`s upserted by an account-scoped key, and `Transaction`s and `Valuation`s appended to the
 * portfolio's own feed, deduplicated by their IBKR ids so re-syncing overlapping reports adds nothing twice.
 */
export const materializeReport = Effect.fn('materializeReport')(function* (
  portfolio: Finance.Portfolio,
  report: Ibkr.Report,
) {
  const { xml } = report;
  const statements = parseStatements(xml);
  const positions = parsePositions(xml);
  const cash = parseCash(xml);
  const openLots = parseOpenLots(xml);
  const closedLots = parseClosedLots(xml);
  const trades = parseTrades(xml);
  const cashTransactions = parseCashTransactions(xml);
  const equity = parseEquitySummary(xml);
  const feed = yield* Database.load(portfolio.feed);
  const portfolioRef = Ref.make(portfolio);

  const baseCurrency =
    portfolio.baseCurrency ??
    statements.find((statement) => statement.baseCurrency)?.baseCurrency ??
    equity.find((row) => row.currency)?.currency ??
    // A row already in base currency converts at exactly 1.
    [...positions, ...trades].find((row) => row.fxRateToBase === 1 && row.currency)?.currency;
  if (!portfolio.baseCurrency && baseCurrency) {
    Obj.update(portfolio, (portfolio) => {
      portfolio.baseCurrency = baseCurrency;
    });
  }

  //
  // Accounts
  //

  const accountIds = new Set<string>();
  for (const row of [
    ...statements,
    ...positions,
    ...cash,
    ...openLots,
    ...closedLots,
    ...trades,
    ...cashTransactions,
  ]) {
    if (row.accountId) {
      accountIds.add(row.accountId);
    }
  }
  const accounts = new Map<string, Finance.Account>();
  for (const accountId of accountIds) {
    const statement = statements.find((statement) => statement.accountId === accountId);
    const account = yield* Ledger.findOrCreateAccount(
      {
        key: { source: IBKR_SOURCE, id: accountId },
        name: `${IBKR_INSTITUTION} ${accountId}`,
        institution: IBKR_INSTITUTION,
        kind: 'brokerage',
        number: accountId,
        currency: statement?.baseCurrency ?? baseCurrency,
      },
      portfolio,
    );
    accounts.set(accountId, account);
  }
  const accountRef = (accountId: string | undefined) => {
    const account = accountId ? accounts.get(accountId) : undefined;
    return account ? Ref.make(account) : undefined;
  };

  //
  // Instruments
  //

  const instruments = new Map<string, Ref.Ref<Finance.Instrument>>();
  const instrumentFor = Effect.fn(function* (row: InstrumentRow) {
    const key = instrumentKey(row);
    const cacheKey = `${key.source}|${key.id}`;
    const cached = instruments.get(cacheKey);
    if (cached) {
      return cached;
    }
    const extraKeys: Finance.ForeignKey[] = [];
    if (row.isin) {
      extraKeys.push({ source: Finance.ISIN_SOURCE, id: row.isin });
    }
    if (row.conid && row.listingExchange) {
      extraKeys.push({ source: Finance.tickerSource(row.listingExchange), id: row.symbol.toUpperCase() });
    }
    const { instrument } = yield* Operation.invoke(FinanceOperation.MaterializeInstrument, {
      key,
      name: row.description,
      symbol: row.symbol,
      exchange: row.listingExchange,
      assetClass: assetClass(row),
      currency: row.currency,
      extraKeys,
    });
    instruments.set(cacheKey, instrument);
    return instrument;
  });

  //
  // Lots
  //

  const existing = yield* Ledger.lotsOf(portfolio);
  const lotsByKey = new Map<string, Finance.Lot>();
  for (const lot of existing) {
    for (const key of Obj.getMeta(lot).keys) {
      if (key.source === IBKR_SOURCE) {
        lotsByKey.set(key.id, lot);
      }
    }
  }

  let lots = 0;
  const seen = new Set<string>();
  for (const snapshot of [...openLots, ...closedLots]) {
    const id = lotKey(snapshot);
    seen.add(id);
    const fields = {
      portfolio: portfolioRef,
      account: accountRef(snapshot.accountId),
      instrument: yield* instrumentFor(snapshot),
      symbol: snapshot.symbol,
      // IBKR signs a disposal's quantity negative; a lot's quantity is the shares it holds.
      quantity: Math.abs(snapshot.quantity),
      acquired: isoDate(snapshot.acquired),
      sold: isoDate(snapshot.sold),
      costBasis: snapshot.costBasis,
      markPrice: snapshot.markPrice,
      value: snapshot.value,
      proceeds: snapshot.proceeds,
      unrealizedPnl: snapshot.unrealizedPnl,
      realizedPnl: snapshot.realizedPnl,
      currency: snapshot.currency,
      fxRate: snapshot.fxRateToBase,
    };

    const legacyId = legacyLotKey(snapshot);
    const match = lotsByKey.get(id) ?? lotsByKey.get(legacyId);
    if (match) {
      Obj.update(match, (match) => {
        Object.assign(match, fields);
        // A lot synced before keys were account-scoped adopts the new key, keeping its object id.
        const keys = Obj.getMeta(match).keys;
        const legacyIndex = keys.findIndex((key) => key.source === IBKR_SOURCE && key.id === legacyId);
        if (legacyIndex !== -1) {
          keys.splice(legacyIndex, 1, { source: IBKR_SOURCE, id });
        }
      });
      lotsByKey.set(id, match);
    } else {
      const lot = yield* Database.add(
        Obj.make(Finance.Lot, {
          [Obj.Meta]: { keys: [{ source: IBKR_SOURCE, id }] },
          [Obj.Parent]: portfolio,
          ...fields,
        }),
      );
      lotsByKey.set(id, lot);
    }
    lots++;
  }

  // Closed lots are history that spans many reports, so only open lots the report no longer lists are removed.
  let removedLots = 0;
  for (const lot of existing) {
    const key = Obj.getMeta(lot).keys.find((key) => key.source === IBKR_SOURCE);
    if (key && !lot.sold && key.id.startsWith('open/') && !seen.has(key.id)) {
      yield* Database.remove(lot);
      removedLots++;
    }
  }

  //
  // Transactions
  //

  const candidates: Finance.Transaction[] = [];
  for (const trade of trades) {
    const fields = {
      kind: trade.side,
      date: isoDate(trade.date) ?? trade.date,
      amount: tradeAmount(trade),
      currency: trade.currency ?? baseCurrency ?? '',
      account: accountRef(trade.accountId),
      instrument: yield* instrumentFor(trade),
      symbol: trade.symbol,
      quantity: Math.abs(trade.quantity),
      price: trade.price,
      commission: trade.commission,
      description: trade.description,
      fxRate: trade.fxRateToBase,
    };
    candidates.push(
      Finance.makeTransaction({ ...fields, key: transactionKey(trade.transactionId ?? trade.tradeId, fields) }),
    );
  }
  for (const row of cashTransactions) {
    const fields = {
      kind: row.kind,
      date: isoDate(row.date) ?? row.date,
      amount: row.amount,
      currency: row.currency || baseCurrency || '',
      account: accountRef(row.accountId),
      instrument: row.symbol ? yield* instrumentFor({ ...row, symbol: row.symbol }) : undefined,
      symbol: row.symbol,
      description: row.description ?? row.type,
      fxRate: row.fxRateToBase,
    };
    candidates.push(Finance.makeTransaction({ ...fields, key: transactionKey(row.transactionId, fields) }));
  }
  const transactions = yield* Ledger.appendTransactions(feed, candidates);

  //
  // Valuations
  //

  const valuations: Finance.Valuation[] = [];
  const valued = new Set<string>();
  for (const row of equity) {
    const date = isoDate(row.reportDate) ?? row.reportDate;
    valued.add(row.accountId ?? '');
    valuations.push(
      makeValuation({
        accountId: row.accountId,
        account: accountRef(row.accountId),
        date,
        currency: row.currency ?? baseCurrency ?? '',
        total: row.total,
        cash: row.cash,
        holdings: row.stock,
      }),
    );
  }
  // Without an equity summary, value each account at the statement's end from its positions and cash.
  for (const statement of statements) {
    const date = isoDate(statement.toDate);
    if (!date || valued.has(statement.accountId ?? '')) {
      continue;
    }
    const accountPositions = positions.filter((position) => position.accountId === statement.accountId);
    const accountCash = cash.filter((entry) => entry.accountId === statement.accountId);
    if (accountPositions.length === 0 && accountCash.length === 0 && statement.baseCash === undefined) {
      continue;
    }
    const currency = statement.baseCurrency ?? baseCurrency ?? '';
    const holdings = accountPositions.reduce(
      (total, position) => total + (position.positionValue ?? 0) * (position.fxRateToBase ?? 1),
      0,
    );
    const cashTotal =
      statement.baseCash ??
      accountCash.reduce(
        (total, entry) => total + entry.endingCash * (entry.fxRateToBase ?? (entry.currency === currency ? 1 : 0)),
        0,
      );
    valuations.push(
      makeValuation({
        accountId: statement.accountId,
        account: accountRef(statement.accountId),
        date,
        currency,
        total: holdings + cashTotal,
        cash: cashTotal,
        holdings,
      }),
    );
  }
  const valuationsAdded = yield* Ledger.appendNew(feed, Finance.Valuation, valuations);

  yield* Database.flush();

  return {
    accounts: accounts.size,
    lots,
    removedLots,
    transactions,
    valuations: valuationsAdded,
  } satisfies IbkrOperation.MaterializeSummary;
});

/**
 * A transaction's foreign key: its IBKR transaction (or trade) id, which tells apart identical same-day fills; for a
 * row without one, its content identity, so a re-import of the same row still adds nothing.
 */
const transactionKey = (
  id: string | undefined,
  fields: Parameters<typeof Ledger.transactionIdentity>[0],
): Finance.ForeignKey => ({ source: IBKR_SOURCE, id: id ?? Ledger.transactionIdentity(fields) });

/** Identity of an instrument: its IBKR conid when known, else its exchange-qualified (or bare) ticker. */
const instrumentKey = (row: InstrumentRow): Finance.ForeignKey => {
  const symbol = row.symbol.toUpperCase();
  if (row.conid) {
    return { source: Finance.IBKR_CONID_SOURCE, id: row.conid };
  }
  return row.listingExchange
    ? { source: Finance.tickerSource(row.listingExchange), id: symbol }
    : { source: 'ticker', id: symbol };
};

/** Maps IBKR's `assetCategory` (refined by `subCategory` for stocks) onto the finance asset classes. */
const assetClass = (row: InstrumentRow): Finance.AssetClass | undefined => {
  switch (row.assetCategory?.toUpperCase()) {
    case undefined:
      return undefined;
    case 'STK':
      switch (row.subCategory?.toUpperCase()) {
        case 'ETF':
          return 'etf';
        case 'ADR':
          return 'adr';
        case 'REIT':
          return 'reit';
        default:
          return 'stock';
      }
    case 'ETF':
      return 'etf';
    case 'FUND':
      return 'mutual_fund';
    case 'OPT':
    case 'FOP':
    case 'IOPT':
      return 'option';
    case 'WAR':
      return 'warrant';
    case 'FUT':
      return 'future';
    case 'BOND':
    case 'BILL':
      return 'bond';
    case 'CRYPTO':
      return 'crypto';
    case 'CASH':
      return 'cash';
    default:
      return 'other';
  }
};

/** Instrument part of a lot key: the conid, which survives symbol changes, else the symbol. */
const lotInstrumentId = (lot: Ibkr.LotSnapshot): string => lot.conid ?? lot.symbol.toUpperCase();

/**
 * A lot's stable, account-scoped key. Quantity is left out so a partial sale updates the open lot in place; an open
 * lot is named by the transaction that opened it, a closed one by the transaction that closed it.
 */
export const lotKey = (lot: Ibkr.LotSnapshot): string => {
  const account = lot.accountId ?? '';
  return lot.sold
    ? `closed/${account}/${lotInstrumentId(lot)}/${lot.transactionId ?? `${lot.acquired ?? ''}+${lot.sold}`}`
    : `open/${account}/${lotInstrumentId(lot)}/${lot.originatingTransactionId ?? lot.acquired ?? ''}`;
};

/** The key lots carried before keys were account-scoped, so those lots are adopted rather than duplicated. */
const legacyLotKey = (lot: Ibkr.LotSnapshot): string =>
  lot.sold
    ? `closed/${lot.symbol}/${lot.acquired ?? ''}/${lot.sold}/${lot.quantity}`
    : `open/${lot.symbol}/${lot.acquired ?? ''}/${lot.quantity}`;

/**
 * A trade's signed cash effect: `-(quantity × price) + commission`. IBKR signs `quantity` negative for sells and
 * reports `ibCommission` already negative, so a buy comes out negative (cash leaves) and a sale positive, both net of
 * commission.
 */
export const tradeAmount = (trade: Ibkr.Trade): number =>
  -(trade.quantity * (trade.price ?? 0)) + (trade.commission ?? 0);

/** IBKR's `YYYYMMDD` or `YYYYMMDD;HHMMSS` (or already ISO) date as an ISO date. */
export const isoDate = (raw: string | undefined): string | undefined => {
  const date = raw?.split(/[;,T ]/)[0];
  if (!date) {
    return undefined;
  }
  return /^\d{8}$/.test(date) ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` : date;
};

const makeValuation = ({
  accountId,
  ...fields
}: Omit<Obj.MakeProps<typeof Finance.Valuation>, 'date'> & { accountId: string | undefined; date: string }) =>
  Obj.make(Finance.Valuation, {
    // One valuation per account per day: a re-sync of the same day adds nothing.
    [Obj.Meta]: { keys: [{ source: IBKR_SOURCE, id: `nav/${accountId ?? ''}/${fields.date}` }] },
    ...fields,
  });
