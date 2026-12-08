//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Feed, Obj, Ref, Type } from '@dxos/echo';
import { Format } from '@dxos/echo/Format';
import * as ConnectorAnnotations from '@dxos/plugin-connector/ConnectorAnnotations';
import { CellLayout } from '@dxos/react-ui-board/types';

import {
  EdgarAdditionalFactsAnnotation,
  EdgarAsOfConceptsAnnotation,
  EdgarFieldAnnotation,
} from '../annotations/index.ts';

// The SEC EDGAR concept mapping on `FundamentalsSnapshot`, which plugin-edgar reads to extract a snapshot.
export {
  EdgarAdditionalFactsAnnotation,
  EdgarAsOfConceptsAnnotation,
  EdgarFieldAnnotation,
  type EdgarFieldSource,
} from '../annotations/index.ts';

/** A foreign key naming an object's origin (`Obj.Meta.keys` entry). */
export const ForeignKey = Schema.Struct({
  source: Schema.String,
  id: Schema.String,
});
export type ForeignKey = Schema.Schema.Type<typeof ForeignKey>;

//
// Instrument
//

export const AssetClass = Schema.Literals([
  'stock',
  'etf',
  'mutual_fund',
  'adr',
  'reit',
  'warrant',
  'option',
  'future',
  'bond',
  'crypto',
  'cash',
  'fx',
  'other',
]);
export type AssetClass = Schema.Schema.Type<typeof AssetClass>;

/** Foreign-key sources for {@link Instrument} identity. */
export const ISIN_SOURCE = 'isin';
export const CUSIP_SOURCE = 'cusip';
export const IBKR_CONID_SOURCE = 'ibkr.com';
export const TRADINGVIEW_SOURCE = 'tradingview.com';

/** Foreign-key source of a currency pair's instrument; the id is the pair, e.g. `PLNUSD`. */
export const FX_SOURCE = 'fx';

/** Exchange-qualified ticker foreign-key source, e.g. `ticker/NASDAQ`. */
export const tickerSource = (exchange: string): string => `ticker/${exchange.toUpperCase()}`;

/**
 * A first-class reference to a tradable security, or to a currency pair (`assetClass: fx`). Holds static identity
 * metadata; its cached daily closes are in the feed it owns, and fundamentals are fetched at view time.
 * Identity lives on `Obj.Meta.keys`: ISIN, CUSIP, IBKR conid, and `ticker/<exchange>`.
 */
export class Instrument extends Type.makeObject<Instrument>(DXN.make('org.dxos.type.finance.instrument', '0.1.0'))(
  Schema.Struct({
    name: Schema.String.pipe(Schema.annotate({ title: 'Name' })),
    symbol: Schema.String.pipe(Schema.annotate({ title: 'Symbol' })),
    exchange: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Exchange' }))),
    assetClass: Schema.optional(AssetClass.pipe(Schema.annotate({ title: 'Asset class' }))),
    currency: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Currency' }))),
    sector: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Sector' }))),
    industry: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Industry' }))),
    country: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Country' }))),
    description: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Description' }))),
    /** Owned feed of the instrument's cached daily closes; made on the first price refresh. */
    feed: Ref.Ref(Feed.Feed).pipe(
      Annotation.SetParent.set(),
      Annotation.FormInputAnnotation.set(false),
      Schema.optional,
    ),
  }).pipe(
    Annotation.LabelAnnotation.set(['symbol', 'name']),
    Annotation.IconAnnotation.set({ icon: 'ph--chart-line-up--regular', hue: 'blue' }),
    Annotation.UserType.set(),
  ),
) {}

/** Checks if a value is an Instrument object. */
export const isInstrument = (value: unknown): value is Instrument => Obj.instanceOf(Instrument, value);

/** The `Feed.kind` of an instrument's owned feed of closes. */
export const INSTRUMENT_FEED_KIND = 'org.dxos.plugin.finance.instrument';

/** A feed of that kind, for an instrument's closes. */
export const makeInstrumentFeed = (name: string): Feed.Feed => Feed.make({ name, kind: INSTRUMENT_FEED_KIND });

/** Whether an instrument is a currency pair rather than something a portfolio holds. */
export const isFxInstrument = (instrument: Instrument): boolean => instrument.assetClass === 'fx';

/** Creates an Instrument with optional foreign keys stamped on `Obj.Meta.keys`. */
export const makeInstrument = (
  props: Obj.MakeProps<typeof Instrument> & { keys?: readonly ForeignKey[] },
): Instrument => {
  const { keys, ...fields } = props;
  return Obj.make(Instrument, {
    ...(keys ? { [Obj.Meta]: { keys: [...keys] } } : {}),
    ...fields,
  });
};

//
// Portfolio and accounts
//

/**
 * A group of accounts, which it aggregates: accounts are its child objects, and each account owns its history. It holds
 * no history itself. `connector` names the connector that feeds it, which offers "Connect" in its toolbar.
 */
export const Portfolio = Schema.Struct({
  name: Schema.String.pipe(Schema.annotate({ title: 'Name' }), Schema.optional),
  /** Currency totals are reported in (ISO 4217); accounts in other currencies convert with their FX rates. */
  baseCurrency: Schema.String.pipe(Schema.annotate({ title: 'Base currency' }), Schema.optional),
  /** Id of the connector that syncs this portfolio (e.g. `ibkr`). */
  connector: Schema.String.pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
  /**
   * A connector's store of the raw reports it fetched, owned by the portfolio; never history. Legacy: before accounts
   * owned their feeds it also held the portfolio's transactions and valuations, which `Ledger.migratePortfolio` moves
   * into the account feeds.
   */
  feed: Ref.Ref(Feed.Feed).pipe(Annotation.SetParent.set(), Schema.optional),
  /** Where the viewer arranged the dashboard's tiles, by tile id; tiles not listed keep their default place. */
  dashboard: Schema.Struct({
    cells: Schema.mutableKey(Schema.Record(Schema.String, CellLayout)),
  }).pipe(Annotation.FormInputAnnotation.set(false), Schema.optional),
}).pipe(
  Annotation.LabelAnnotation.set(['name']),
  Annotation.IconAnnotation.set({ icon: 'ph--briefcase--regular', hue: 'green' }),
  Annotation.UserType.set(),
  ConnectorAnnotations.ConnectorAuthAnnotation.set({
    // Read off the object rather than through `isPortfolio`, which would make the schema refer to itself.
    connectorIds: (object): readonly string[] => {
      const connector: unknown = Reflect.get(object, 'connector');
      return typeof connector === 'string' && connector.length > 0 ? [connector] : [];
    },
  }),
  Type.makeObject(DXN.make('org.dxos.type.finance.portfolio', '0.1.0')),
);
export type Portfolio = Type.InstanceType<typeof Portfolio>;

/** Checks if a value is a Portfolio object. */
export const isPortfolio = (value: unknown): value is Portfolio => Obj.instanceOf(Portfolio, value);

/** The `Feed.kind` of a portfolio's raw-report store. */
export const PORTFOLIO_FEED_KIND = 'org.dxos.plugin.finance.portfolio';

/** A feed of that kind, for a connector portfolio's raw reports. */
export const makeReportFeed = (name?: string): Feed.Feed =>
  Feed.make({ name: name ?? 'Portfolio', kind: PORTFOLIO_FEED_KIND });

/** Creates a Portfolio; one synced by a `connector` gets the feed its raw reports are kept in. */
export const makePortfolio = (props: Omit<Obj.MakeProps<typeof Portfolio>, 'feed'> = {}): Portfolio =>
  Obj.make(Portfolio, { ...(props.connector ? { feed: Ref.make(makeReportFeed(props.name)) } : {}), ...props });

export const AccountKind = Schema.Literals(['brokerage', 'checking', 'savings', 'credit-card', 'crypto', 'other']);
export type AccountKind = Schema.Schema.Type<typeof AccountKind>;

/**
 * An account at a financial institution: a brokerage account, a bank account or a card; or a `crypto` account watching
 * public addresses on one `chain`, which the plugin for that chain syncs. Keyed on `Obj.Meta.keys` by its institution's
 * account id; a child of the {@link Portfolio} it belongs to, if any. The account owns its history: its
 * {@link Transaction}s and {@link Valuation}s are the items of its `feed`, and its {@link Lot}s are its child objects,
 * so moving the account to another portfolio moves all of it.
 */
export class Account extends Type.makeObject<Account>(DXN.make('org.dxos.type.finance.account', '0.1.0'))(
  Schema.Struct({
    name: Schema.String.pipe(Schema.annotate({ title: 'Name' })),
    institution: Schema.String.pipe(Schema.annotate({ title: 'Institution' })),
    kind: AccountKind.pipe(Schema.annotate({ title: 'Kind' }), Schema.optional),
    /** Account number as the institution shows it; may be masked (`•••• 1234`). */
    number: Schema.String.pipe(Schema.annotate({ title: 'Number' }), Schema.optional),
    /** The account's own currency (ISO 4217). */
    currency: Schema.String.pipe(Schema.annotate({ title: 'Currency' }), Schema.optional),
    /** The chain a `crypto` account's addresses are on (`bitcoin`, `ethereum`): the plugin for that chain syncs it. */
    chain: Schema.String.pipe(Schema.annotate({ title: 'Chain' }), Schema.optional),
    /** Public addresses a `crypto` account watches; never keys, since nothing signs for the account. */
    addresses: Schema.Array(Schema.String).pipe(Schema.annotate({ title: 'Addresses' }), Schema.optional),
    /** Owned feed holding the account's history; made with the account, or on first use for an older one. */
    feed: Ref.Ref(Feed.Feed).pipe(
      Annotation.SetParent.set(),
      Annotation.FormInputAnnotation.set(false),
      Schema.optional,
    ),
  }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--bank--regular', hue: 'green' }),
    Annotation.UserType.set(),
  ),
) {}

/** Checks if a value is an Account object. */
export const isAccount = (value: unknown): value is Account => Obj.instanceOf(Account, value);

/** The `Feed.kind` of an account's owned feed. */
export const ACCOUNT_FEED_KIND = 'org.dxos.plugin.finance.account';

/** A feed of that kind, for an account's history. */
export const makeAccountFeed = (name: string): Feed.Feed => Feed.make({ name, kind: ACCOUNT_FEED_KIND });

/** Creates an Account with its owned feed. */
export const makeAccount = (props: Omit<Obj.MakeProps<typeof Account>, 'feed'>): Account =>
  Obj.make(Account, { ...props, feed: Ref.make(makeAccountFeed(props.name)) });

//
// Lots, transactions and valuations
//

/**
 * A tax lot, a child of the {@link Account} that holds it. An OPEN lot — still held — has no `sold` date and carries the current `markPrice`/`value` and
 * `unrealizedPnl`. A CLOSED lot — a realized disposal — has a `sold` date plus `proceeds` and `realizedPnl`.
 * Amounts are in `currency`; `fxRate` converts them to the portfolio's base currency.
 */
export class Lot extends Type.makeObject<Lot>(DXN.make('org.dxos.type.finance.lot', '0.1.0'))(
  Schema.Struct({
    /** Legacy: a lot belongs to its account, and through it to the account's portfolio. Not written any more. */
    portfolio: Schema.optional(Ref.Ref(Portfolio).pipe(Annotation.FormInputAnnotation.set(false))),
    /** The account holding the lot, which is also its parent. Optional only for lots stored before it was required. */
    account: Schema.optional(Ref.Ref(Account)),
    instrument: Ref.Ref(Instrument),
    symbol: Schema.String.pipe(Schema.annotate({ title: 'Symbol' })),
    quantity: Schema.Number.pipe(Schema.annotate({ title: 'Quantity' })),
    acquired: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Acquired' }))),
    sold: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Sold' }))),
    costBasis: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Cost basis' }))),
    markPrice: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Mark price' }))),
    value: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Value' }))),
    proceeds: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Proceeds' }))),
    unrealizedPnl: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Unrealized P/L' }))),
    realizedPnl: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Realized P/L' }))),
    currency: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Currency' }))),
    fxRate: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'FX rate to base' }))),
  }).pipe(
    Annotation.LabelAnnotation.set(['symbol', 'quantity']),
    Annotation.IconAnnotation.set({ icon: 'ph--stack--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/** Checks if a value is a Lot object. */
export const isLot = (value: unknown): value is Lot => Obj.instanceOf(Lot, value);

/** What a {@link Transaction} records. */
export const TransactionKind = Schema.Literals([
  /** Securities bought. */
  'buy',
  /** Securities sold. */
  'sell',
  'dividend',
  'interest',
  'fee',
  'tax',
  /** Cash paid in. */
  'deposit',
  /** Cash paid out. */
  'withdrawal',
  /** Cash moved between own accounts. */
  'transfer',
  /** A card or bank payment to a merchant or payee. */
  'payment',
  /** Money returned by a merchant or payee. */
  'refund',
  /** Anything else; with no cash and a signed `quantity`, a corporate action that adds or removes shares. */
  'other',
]);
export type TransactionKind = Schema.Schema.Type<typeof TransactionKind>;

/**
 * One movement of money or securities in an account, an item of that account's feed. `account` repeats which
 * account that is, for a reader holding rows of several feeds at once. `amount` is the signed cash effect in `currency`
 * (negative for money leaving the account); `quantity` and `price` describe securities when there are any.
 * Keyed on `Obj.Meta.keys` by its origin (IBKR transaction id, email message id, statement line) so a re-import
 * adds nothing twice.
 */
export class Transaction extends Type.makeObject<Transaction>(DXN.make('org.dxos.type.finance.transaction', '0.1.0'))(
  Schema.Struct({
    kind: TransactionKind.pipe(Schema.annotate({ title: 'Kind' })),
    /** ISO date (`2026-11-30`) or date-time. */
    date: Schema.String.pipe(Schema.annotate({ title: 'Date' })),
    amount: Schema.Number.pipe(Schema.annotate({ title: 'Amount' })),
    currency: Schema.String.pipe(Schema.annotate({ title: 'Currency' })),
    account: Schema.optional(Ref.Ref(Account)),
    instrument: Schema.optional(Ref.Ref(Instrument)),
    symbol: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Symbol' }))),
    /** Shares traded (positive) on a buy or sell; on a zero-cash `other` row (a split), the shares added or removed. */
    quantity: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Quantity' }))),
    price: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Price' }))),
    commission: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Commission' }))),
    /** Merchant, payee or payer. */
    counterparty: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Counterparty' }))),
    description: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Description' }))),
    fxRate: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'FX rate to base' }))),
  }).pipe(
    Annotation.LabelAnnotation.set(['description', 'counterparty', 'symbol']),
    Annotation.IconAnnotation.set({ icon: 'ph--receipt--regular', hue: 'green' }),
  ),
) {}

/** Checks if a value is a Transaction object. */
export const isTransaction = (value: unknown): value is Transaction => Obj.instanceOf(Transaction, value);

/** Creates a Transaction keyed by its origin. */
export const makeTransaction = (props: Obj.MakeProps<typeof Transaction> & { readonly key?: ForeignKey }) => {
  const { key, ...fields } = props;
  return Obj.make(Transaction, { ...(key ? { [Obj.Meta]: { keys: [{ ...key }] } } : {}), ...fields });
};

/**
 * Where a {@link Valuation} comes from: `reported`, a balance a statement or broker states (evidence); or `computed`,
 * derived from the ledger and prices by a script or importer.
 */
export const ValuationSource = Schema.Literals(['reported', 'computed']);
export type ValuationSource = Schema.Schema.Type<typeof ValuationSource>;

/** The value of one account on one day, in `currency`; an item of that account's feed. */
export class Valuation extends Type.makeObject<Valuation>(DXN.make('org.dxos.type.finance.valuation', '0.1.0'))(
  Schema.Struct({
    account: Schema.optional(Ref.Ref(Account)),
    /** ISO date. */
    date: Schema.String,
    currency: Schema.String,
    /** Net asset value: holdings plus cash. */
    total: Schema.Number,
    cash: Schema.optional(Schema.Number),
    holdings: Schema.optional(Schema.Number),
    /** Absent reads as `reported`, which every valuation written before the field existed was taken to be. */
    source: Schema.optional(ValuationSource.pipe(Schema.annotate({ title: 'Source' }))),
  }).pipe(Annotation.IconAnnotation.set({ icon: 'ph--chart-line--regular', hue: 'green' })),
) {}

/** Signs `amount` by kind when a source states only a magnitude: money in is positive, money out negative. */
export const signedAmount = (kind: TransactionKind, magnitude: number): number => {
  const value = Math.abs(magnitude);
  switch (kind) {
    case 'buy':
    case 'fee':
    case 'tax':
    case 'withdrawal':
    case 'payment':
      return -value;
    case 'sell':
    case 'dividend':
    case 'interest':
    case 'deposit':
    case 'refund':
      return value;
    case 'transfer':
    case 'other':
      return magnitude;
  }
};

//
// Fundamentals (transient, returned by operations)
//

/** Valuation multiples, computed from a market price and SEC EDGAR filings. */
export const FundamentalsValuation = Schema.Struct({
  marketCap: Schema.optional(
    Format.Currency({ decimals: 0, code: 'USD' }).pipe(
      Annotation.FormInputAnnotation.set(false),
      Schema.annotate({ title: 'Market cap' }),
    ),
  ),
  pe: Schema.optional(
    Schema.Number.pipe(
      Schema.check(Schema.isMultipleOf(0.01)),
      Annotation.FormInputAnnotation.set(false),
      Schema.annotate({ title: 'P/E' }),
    ),
  ),
  pb: Schema.optional(
    Schema.Number.pipe(
      Schema.check(Schema.isMultipleOf(0.01)),
      Annotation.FormInputAnnotation.set(false),
      Schema.annotate({ title: 'P/B' }),
    ),
  ),
}).pipe(Schema.annotate({ title: 'Valuation' }));
export type FundamentalsValuation = Schema.Schema.Type<typeof FundamentalsValuation>;

/** Income-statement metrics from SEC EDGAR XBRL. */
export const FundamentalsPerformance = Schema.Struct({
  revenue: Schema.optional(
    Format.Currency({ decimals: 0, code: 'USD' }).pipe(
      EdgarFieldAnnotation.set({
        type: 'concept',
        concepts: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'],
      }),
      Schema.annotate({ title: 'Revenue' }),
    ),
  ),
  netIncome: Schema.optional(
    Format.Currency({ decimals: 0, code: 'USD' }).pipe(
      EdgarFieldAnnotation.set({
        type: 'concept',
        concepts: ['NetIncomeLoss', 'ProfitLoss'],
      }),
      Schema.annotate({ title: 'Net income' }),
    ),
  ),
  eps: Schema.optional(
    Format.Currency({ decimals: 2, code: 'USD' }).pipe(
      EdgarFieldAnnotation.set({
        type: 'concept',
        concepts: ['EarningsPerShareDiluted', 'EarningsPerShareBasic'],
        units: ['USD/shares', 'USD'],
      }),
      Schema.annotate({ title: 'EPS' }),
    ),
  ),
}).pipe(Schema.annotate({ title: 'Performance' }));
export type FundamentalsPerformance = Schema.Schema.Type<typeof FundamentalsPerformance>;

/** Profitability and leverage ratios derived from SEC EDGAR XBRL. */
export const FundamentalsRatios = Schema.Struct({
  roe: Schema.optional(
    Format.Percent({ decimals: 1 }).pipe(
      EdgarFieldAnnotation.set({
        type: 'ratio',
        numerator: { concepts: ['NetIncomeLoss', 'ProfitLoss'] },
        denominator: {
          concepts: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'],
        },
      }),
      Schema.annotate({ title: 'ROE' }),
    ),
  ),
  debtToEquity: Schema.optional(
    Schema.Number.pipe(
      EdgarFieldAnnotation.set({
        type: 'ratio',
        numerator: { concepts: ['Liabilities'] },
        denominator: {
          concepts: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'],
        },
      }),
      Schema.check(Schema.isMultipleOf(0.01)),
      Schema.annotate({ title: 'Debt / equity' }),
    ),
  ),
}).pipe(Schema.annotate({ title: 'Ratios' }));
export type FundamentalsRatios = Schema.Schema.Type<typeof FundamentalsRatios>;

/** Remaining us-gaap concepts from SEC EDGAR, keyed by XBRL concept name. */
export const FundamentalsAdditional = Schema.Struct({
  additionalFacts: Schema.optional(
    Schema.Record(Schema.String, Schema.Number).pipe(
      EdgarAdditionalFactsAnnotation.set(true),
      Schema.annotate({ title: 'Additional facts' }),
    ),
  ),
}).pipe(Schema.annotate({ title: 'Additional' }));
export type FundamentalsAdditional = Schema.Schema.Type<typeof FundamentalsAdditional>;

/** Transient fundamentals snapshot returned by `FinanceOperation.GetInstrumentFundamentals` from SEC EDGAR. */
export const FundamentalsSnapshot = Schema.Struct({
  asOf: Schema.optional(
    Schema.String.pipe(Annotation.FormInputAnnotation.set(false), Schema.annotate({ title: 'As of' })),
  ),
  valuation: Schema.optional(FundamentalsValuation),
  performance: Schema.optional(FundamentalsPerformance),
  ratios: Schema.optional(FundamentalsRatios),
  additional: Schema.optional(FundamentalsAdditional),
}).pipe(
  EdgarAsOfConceptsAnnotation.set([
    ['NetIncomeLoss', 'ProfitLoss'],
    ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'],
    ['Assets'],
  ]),
);
export type FundamentalsSnapshot = Schema.Schema.Type<typeof FundamentalsSnapshot>;

//
// Observations (research feeds)
//

/** What an {@link Observation} records. */
export const ObservationKind = Schema.Literals([
  /** A daily OHLCV bar. */
  'price',
  /** FINRA daily short-sale volume. */
  'short-volume',
  /** One non-derivative transaction of an SEC Form 4. */
  'insider-trade',
  /** One holding row of an SEC 13F information table. */
  'holding',
  /** An SEC filing (8-K, 10-Q, 10-K, S-1, …) as listed in a company's EDGAR feed. */
  'filing',
  /** A congressional financial-disclosure filing (House periodic transaction report). */
  'congress-filing',
]);
export type ObservationKind = Schema.Schema.Type<typeof ObservationKind>;

/**
 * One row of structured market data, as a source published it. Lives in a source's feed with the origin's foreign key
 * on `Obj.Meta.keys`; the pipeline turns it into facts deterministically, without a model. `values` and `labels` are
 * stored as records; {@link ObservationFields} gives each kind's fields, which {@link makeObservation} enforces.
 */
export class Observation extends Type.makeObject<Observation>(DXN.make('org.dxos.type.finance.observation', '0.1.0'))(
  Schema.Struct({
    kind: ObservationKind,
    /** Ticker the row is about, canonical (`BRK.B`), when it names one. */
    symbol: Schema.String.pipe(Schema.optional),
    /** Company or issuer name as the source spells it. */
    issuer: Schema.String.pipe(Schema.optional),
    /** ISO date (or time) the row refers to: trading day, transaction date, filing date. */
    date: Schema.String,
    /** Link to the source document. */
    link: Schema.String.pipe(Schema.optional),
    /** Numeric fields (close, volume, shares, price, value, …). */
    values: Schema.Record(Schema.String, Schema.Number),
    /** Text fields (owner, role, transaction code, form type, …). */
    labels: Schema.Record(Schema.String, Schema.String),
  }).pipe(
    Annotation.LabelAnnotation.set(['symbol']),
    Annotation.IconAnnotation.set({ icon: 'ph--chart-line--regular', hue: 'green' }),
  ),
) {}

const NoFields = Schema.Struct({});

/** The `values` and `labels` each {@link ObservationKind} carries. */
export const ObservationFields = {
  'price': {
    values: Schema.Struct({
      close: Schema.Number,
      open: Schema.optional(Schema.Number),
      high: Schema.optional(Schema.Number),
      low: Schema.optional(Schema.Number),
      volume: Schema.optional(Schema.Number),
      changePercent: Schema.optional(Schema.Number),
    }),
    /**
     * `currency` is the listing's quote currency, which converting a close to a portfolio's base currency needs.
     * `instrument` is the id of the instrument whose feed holds the close, since a query over many feeds does not say
     * which feed a row came from.
     */
    labels: Schema.Struct({ currency: Schema.optional(Schema.String), instrument: Schema.optional(Schema.String) }),
  },
  'short-volume': {
    values: Schema.Struct({
      shortVolume: Schema.Number,
      shortExemptVolume: Schema.Number,
      totalVolume: Schema.Number,
      shortRatio: Schema.Number,
    }),
    labels: NoFields,
  },
  'insider-trade': {
    values: Schema.Struct({
      shares: Schema.Number,
      price: Schema.optional(Schema.Number),
      sharesAfter: Schema.optional(Schema.Number),
    }),
    labels: Schema.Struct({
      owner: Schema.String,
      role: Schema.String,
      code: Schema.String,
      direction: Schema.optional(Schema.String),
    }),
  },
  'holding': {
    values: Schema.Struct({ value: Schema.Number, shares: Schema.Number }),
    labels: Schema.Struct({ holder: Schema.String, cusip: Schema.String }),
  },
  'filing': {
    values: NoFields,
    labels: Schema.Struct({
      form: Schema.String,
      formName: Schema.optional(Schema.String),
      items: Schema.optional(Schema.String),
    }),
  },
  'congress-filing': {
    values: NoFields,
    labels: Schema.Struct({ member: Schema.String, district: Schema.String, filingType: Schema.String }),
  },
} as const satisfies Record<
  ObservationKind,
  {
    values: Schema.Codec<Record<string, number | undefined>>;
    labels: Schema.Codec<Record<string, string | undefined>>;
  }
>;

type ObservationFieldsOf<K extends ObservationKind> = {
  readonly values: Schema.Schema.Type<(typeof ObservationFields)[K]['values']>;
  readonly labels: Schema.Schema.Type<(typeof ObservationFields)[K]['labels']>;
};

/** Drops absent optional fields, since the stored records hold only present values. */
const present = <V>(record: Record<string, V | undefined>): Record<string, V> =>
  Object.fromEntries(Object.entries(record).filter((entry): entry is [string, V] => entry[1] !== undefined));

/** Creates an {@link Observation} keyed by its origin, checking `values` and `labels` against its kind's fields. */
export const makeObservation = <K extends ObservationKind>(
  props: Omit<Obj.MakeProps<typeof Observation>, 'kind' | 'values' | 'labels'> & {
    readonly kind: K;
    readonly key: ForeignKey;
  } & Partial<ObservationFieldsOf<K>>,
): Observation => {
  const { key, kind, values = {}, labels = {}, ...rest } = props;
  const fields = ObservationFields[kind];
  const decodedValues = Schema.decodeUnknownSync(fields.values)(values);
  const decodedLabels = Schema.decodeUnknownSync(fields.labels)(labels);
  return Obj.make(Observation, {
    [Obj.Meta]: { keys: [{ ...key }] },
    ...rest,
    kind,
    values: present<number>(decodedValues),
    labels: present<string>(decodedLabels),
  });
};

/** The `Feed.kind` prefix of the feeds a finance source writes, one feed per source. */
export const FEED_KIND = 'org.dxos.plugin.finance.feed';

/** The kind of a source's feed. */
export const feedKind = (source: string): string => `${FEED_KIND}/${source}`;
