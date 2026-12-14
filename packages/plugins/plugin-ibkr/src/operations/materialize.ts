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
  parseTransfers,
} from '../services/index.ts';

/** The fields that identify an instrument on any Flex row. */
type InstrumentRow = Pick<
  Ibkr.Position,
  'symbol' | 'conid' | 'isin' | 'listingExchange' | 'assetCategory' | 'subCategory' | 'description' | 'currency'
>;

/**
 * Materializes one Flex report into finance objects: an `Account` per Flex account, an `Instrument` per security,
 * `Lot`s upserted under their account by an account-scoped key, and `Transaction`s and `Valuation`s appended to their
 * account's feed, deduplicated by their IBKR ids so re-syncing overlapping reports adds nothing twice. An account is
 * found by its IBKR id wherever it is — one moved to another portfolio keeps syncing there — and made under
 * `portfolio` only when the space has none.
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
  const transfers = parseTransfers(xml);
  const equity = parseEquitySummary(xml);
  yield* Ledger.migratePortfolio(portfolio);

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
    ...transfers,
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
      { acrossPortfolios: true },
    );
    accounts.set(accountId, account);
  }
  let unassigned: Finance.Account | undefined;
  /** The account a row belongs to; a row that names none goes to the portfolio's unassigned account. */
  const accountFor = Effect.fn(function* (accountId: string | undefined) {
    const account = accountId ? accounts.get(accountId) : undefined;
    if (account) {
      return account;
    }
    unassigned ??= yield* Ledger.unassignedAccount(portfolio);
    return unassigned;
  });
  /** IBKR's rate converts to the report's base, so it is kept only where the account's portfolio shares that base. */
  const rateFor = (account: Finance.Account, rate: number | undefined): number | undefined => {
    const home = Obj.getParent(account);
    const homeBase = Finance.isPortfolio(home) ? home.baseCurrency : undefined;
    return homeBase === undefined || baseCurrency === undefined || homeBase === baseCurrency ? rate : undefined;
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

  // The report's accounts' lots, wherever the accounts are, and any still under this portfolio.
  const existing = [
    ...new Map(
      [
        ...(yield* Ledger.lotsOf(portfolio)),
        ...(yield* Effect.forEach([...accounts.values()], (account) => Ledger.lotsOf(account))).flat(),
      ].map((lot) => [lot.id, lot]),
    ).values(),
  ];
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
    const account = yield* accountFor(snapshot.accountId);
    const fields = {
      account: Ref.make(account),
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
      fxRate: rateFor(account, snapshot.fxRateToBase),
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
      if (Obj.getParent(match)?.id !== account.id) {
        Obj.setParent(match, account);
      }
      lotsByKey.set(id, match);
    } else {
      const lot = yield* Database.add(
        Obj.make(Finance.Lot, {
          [Obj.Meta]: { keys: [{ source: IBKR_SOURCE, id }] },
          [Obj.Parent]: account,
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

  /** Rows grouped by the account whose feed takes them. */
  const byAccount = <T>() => {
    const groups = new Map<string, { account: Finance.Account; rows: T[] }>();
    return {
      groups,
      add: (account: Finance.Account, row: T) => {
        const group = groups.get(account.id) ?? { account, rows: [] };
        group.rows.push(row);
        groups.set(account.id, group);
      },
    };
  };

  const candidates = byAccount<Finance.Transaction>();
  for (const trade of trades) {
    const account = yield* accountFor(trade.accountId);
    const fields = {
      kind: trade.side,
      date: isoDate(trade.date) ?? trade.date,
      amount: tradeAmount(trade),
      currency: trade.currency ?? baseCurrency ?? '',
      account: Ref.make(account),
      instrument: yield* instrumentFor(trade),
      symbol: trade.symbol,
      quantity: Math.abs(trade.quantity),
      price: trade.price,
      commission: trade.commission,
      description: trade.description,
      fxRate: rateFor(account, trade.fxRateToBase),
    };
    candidates.add(
      account,
      Finance.makeTransaction({ ...fields, key: transactionKey(trade.transactionId ?? trade.tradeId, fields) }),
    );
  }
  for (const row of cashTransactions) {
    const account = yield* accountFor(row.accountId);
    const fields = {
      kind: row.kind,
      date: isoDate(row.date) ?? row.date,
      amount: row.amount,
      currency: row.currency || baseCurrency || '',
      account: Ref.make(account),
      instrument: row.symbol ? yield* instrumentFor({ ...row, symbol: row.symbol }) : undefined,
      symbol: row.symbol,
      description: row.description ?? row.type,
      fxRate: rateFor(account, row.fxRateToBase),
    };
    candidates.add(account, Finance.makeTransaction({ ...fields, key: transactionKey(row.transactionId, fields) }));
  }
  // A position moved in or out without a trade is a zero-cash row with a signed quantity, which the ledger replay
  // reads as shares arriving or leaving.
  for (const transfer of transfers) {
    const account = yield* accountFor(transfer.accountId);
    const kind: Finance.TransactionKind = transfer.quantity < 0 ? 'withdrawal' : 'deposit';
    const fields = {
      kind,
      date: isoDate(transfer.date) ?? transfer.date,
      amount: 0,
      currency: transfer.currency ?? baseCurrency ?? '',
      account: Ref.make(account),
      instrument: yield* instrumentFor(transfer),
      symbol: transfer.symbol,
      quantity: transfer.quantity,
      price: transfer.price,
      description: transfer.description ?? transfer.type,
      fxRate: rateFor(account, transfer.fxRateToBase),
    };
    candidates.add(
      account,
      Finance.makeTransaction({
        ...fields,
        key: transactionKey(transfer.transactionId ? `transfer/${transfer.transactionId}` : undefined, fields),
      }),
    );
  }
  let transactions = 0;
  for (const { account, rows } of candidates.groups.values()) {
    transactions += yield* Ledger.appendTransactions(account, rows);
  }

  //
  // Valuations
  //

  const valuations = byAccount<Finance.Valuation>();
  const valued = new Set<string>();
  for (const row of equity) {
    const date = isoDate(row.reportDate) ?? row.reportDate;
    valued.add(row.accountId ?? '');
    const account = yield* accountFor(row.accountId);
    valuations.add(
      account,
      makeValuation({
        accountId: row.accountId,
        account: Ref.make(account),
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
    const account = yield* accountFor(statement.accountId);
    valuations.add(
      account,
      makeValuation({
        accountId: statement.accountId,
        account: Ref.make(account),
        date,
        currency,
        total: holdings + cashTotal,
        cash: cashTotal,
        holdings,
      }),
    );
  }
  let valuationsAdded = 0;
  for (const { account, rows } of valuations.groups.values()) {
    valuationsAdded += yield* Ledger.appendValuations(account, rows);
  }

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
