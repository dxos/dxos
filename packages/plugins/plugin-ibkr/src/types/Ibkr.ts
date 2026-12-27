//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { DXN, Type } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import { IBKR_CONNECTOR_ID } from '../constants.ts';

/**
 * A persisted Interactive Brokers Flex report, kept in its portfolio's report store (`Finance.Portfolio.feed`).
 * Stores the raw Flex Web Service XML; reads parse it, so the rate-limited API is touched only by sync.
 */
export const Report = Schema.Struct({
  /** Raw Flex Web Service XML (`<FlexQueryResponse>`). */
  xml: Schema.String,
  /** ISO timestamp when the report was fetched from IBKR (or imported). */
  fetchedAt: Schema.String,
}).pipe(Type.makeObject(DXN.make('org.dxos.type.ibkr.PortfolioReport', '0.1.0')));

export type Report = Type.InstanceType<typeof Report>;

/** Whether a value is a portfolio this connector syncs: a `Finance.Portfolio` with connector `ibkr`. */
export const isPortfolio = (value: unknown): value is Finance.Portfolio =>
  Finance.isPortfolio(value) && value.connector === IBKR_CONNECTOR_ID;

//
// Parsed Flex rows (transient; never persisted).
//

/**
 * Attributes every Flex row may carry. IBKR emits a column only when the Flex query selects it, so all are optional;
 * `accountId` falls back to the enclosing `<FlexStatement>`'s.
 */
const RowFields = Schema.Struct({
  accountId: Schema.optional(Schema.String),
  /** IBKR contract id: the stable identity of an instrument across symbol changes. */
  conid: Schema.optional(Schema.String),
  isin: Schema.optional(Schema.String),
  /** Primary listing exchange, e.g. `NASDAQ`, `NYSE`. */
  listingExchange: Schema.optional(Schema.String),
  /** `STK`, `OPT`, `FUT`, `BOND`, `FUND`, `CASH`, … */
  assetCategory: Schema.optional(Schema.String),
  /** `ETF`, `ADR`, `REIT`, `COMMON`, … (refines `assetCategory`). */
  subCategory: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  currency: Schema.optional(Schema.String),
  /** Multiplier converting the row's `currency` amounts into the account's base currency. */
  fxRateToBase: Schema.optional(Schema.Number),
});

/** An open position (the aggregate row per instrument) parsed from a Flex report. */
export const Position = Schema.Struct({
  ...RowFields.fields,
  symbol: Schema.String,
  quantity: Schema.Number,
  markPrice: Schema.optional(Schema.Number),
  positionValue: Schema.optional(Schema.Number),
  costBasis: Schema.optional(Schema.Number),
  unrealizedPnl: Schema.optional(Schema.Number),
});
export type Position = Schema.Schema.Type<typeof Position>;

/** A cash balance per currency parsed from a Flex report's Cash Report. */
export const Cash = Schema.Struct({
  ...RowFields.fields,
  currency: Schema.String,
  endingCash: Schema.Number,
});
export type Cash = Schema.Schema.Type<typeof Cash>;

export const TradeSide = Schema.Literals(['buy', 'sell']);
export type TradeSide = Schema.Schema.Type<typeof TradeSide>;

/** A trade execution parsed from a Flex report. `quantity` is signed as IBKR reports it (negative for sells). */
export const Trade = Schema.Struct({
  ...RowFields.fields,
  /** IBKR `tradeDate` (`YYYYMMDD`) or `dateTime`. */
  date: Schema.String,
  side: TradeSide,
  quantity: Schema.Number,
  symbol: Schema.String,
  price: Schema.optional(Schema.Number),
  /** IBKR `ibCommission`: already negative when charged. */
  commission: Schema.optional(Schema.Number),
  transactionId: Schema.optional(Schema.String),
  tradeId: Schema.optional(Schema.String),
});
export type Trade = Schema.Schema.Type<typeof Trade>;

/**
 * A tax lot parsed from a Flex report, before it is materialized as a `Finance.Lot`. Open lots come from per-lot
 * Open Positions rows; closed lots (realized disposals) from `<Lot>` rows in the Trades section.
 */
// TODO(dmaretskyi): Derive the shared fields from `Finance.Lot` once `Type` exposes a typesafe properties schema.
export const LotSnapshot = Schema.Struct({
  ...RowFields.fields,
  symbol: Schema.String,
  quantity: Schema.Number,
  /** Acquisition date (IBKR `openDateTime`). */
  acquired: Schema.optional(Schema.String),
  /** Disposal date (IBKR `tradeDate`/`dateTime`); absent while the lot is still open. */
  sold: Schema.optional(Schema.String),
  /** Cost basis of the lot (IBKR `costBasisMoney` when open, `cost` when closed). */
  costBasis: Schema.optional(Schema.Number),
  /** Current mark price — open lots only. */
  markPrice: Schema.optional(Schema.Number),
  /** Current market value — open lots only (IBKR `positionValue`). */
  value: Schema.optional(Schema.Number),
  /** Sale proceeds — closed lots only. */
  proceeds: Schema.optional(Schema.Number),
  /** Unrealized gain/loss — open lots only (IBKR `fifoPnlUnrealized`). */
  unrealizedPnl: Schema.optional(Schema.Number),
  /** Realized gain/loss — closed lots only (IBKR `fifoPnlRealized`). */
  realizedPnl: Schema.optional(Schema.Number),
  /** The transaction that opened the lot; stable across partial sales, so it keys open lots. */
  originatingTransactionId: Schema.optional(Schema.String),
  /** The closing transaction — closed lots only. */
  transactionId: Schema.optional(Schema.String),
});
export type LotSnapshot = Schema.Schema.Type<typeof LotSnapshot>;

/** A Cash Transactions row: dividends, interest, withholding tax, fees, deposits and withdrawals. */
export const CashTransactionRow = Schema.Struct({
  ...RowFields.fields,
  kind: Finance.TransactionKind,
  /** IBKR `type`, e.g. `Dividends`, `Withholding Tax`. */
  type: Schema.String,
  /** IBKR `dateTime`, `reportDate` or `settleDate`. */
  date: Schema.String,
  /** Signed cash effect in `currency`, as IBKR reports it. */
  amount: Schema.Number,
  currency: Schema.String,
  symbol: Schema.optional(Schema.String),
  transactionId: Schema.optional(Schema.String),
});
export type CashTransactionRow = Schema.Schema.Type<typeof CashTransactionRow>;

/** A Transfers row that moves a position in or out with no trade (ACATS, FOP, internal): shares, not cash. */
export const TransferRow = Schema.Struct({
  ...RowFields.fields,
  symbol: Schema.String,
  /** IBKR `date`, `dateTime` or `settleDate`. */
  date: Schema.String,
  /** Shares moved, signed: positive into the account, negative out of it. */
  quantity: Schema.Number,
  /** IBKR `transferPrice`, else `positionAmount` per share: the position's price on the transfer day. */
  price: Schema.optional(Schema.Number),
  /** IBKR `type`, e.g. `ACATS`, `FOP`, `INTERNAL`. */
  type: Schema.optional(Schema.String),
  transactionId: Schema.optional(Schema.String),
});
export type TransferRow = Schema.Schema.Type<typeof TransferRow>;

/** An `<EquitySummaryByReportDateInBase>` row: an account's net asset value on one day, in base currency. */
export const EquitySummaryRow = Schema.Struct({
  accountId: Schema.optional(Schema.String),
  /** Base currency, from `currency` or the statement's `AccountInformation`. */
  currency: Schema.optional(Schema.String),
  reportDate: Schema.String,
  total: Schema.Number,
  cash: Schema.optional(Schema.Number),
  stock: Schema.optional(Schema.Number),
});
export type EquitySummaryRow = Schema.Schema.Type<typeof EquitySummaryRow>;

/** One `<FlexStatement>`: the account it covers and its period. */
export const Statement = Schema.Struct({
  accountId: Schema.optional(Schema.String),
  fromDate: Schema.optional(Schema.String),
  toDate: Schema.optional(Schema.String),
  /** Base currency from `<AccountInformation>`, when the query includes it. */
  baseCurrency: Schema.optional(Schema.String),
  /** IBKR `BASE_SUMMARY` cash row: total cash in base currency. */
  baseCash: Schema.optional(Schema.Number),
});
export type Statement = Schema.Schema.Type<typeof Statement>;
