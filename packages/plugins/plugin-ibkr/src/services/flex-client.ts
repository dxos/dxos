//
// Copyright 2026 DXOS.org
//

import { proxyFetchLegacy } from '@dxos/edge-client/cors-proxy';
import * as Finance from '@dxos/plugin-finance/Finance';

import { Ibkr } from '#types';

import { FLEX_BASE_URL } from '../constants.ts';
import { IbkrUnexpectedFormatError } from '../errors.ts';

export type FlexReport = {
  positions: Ibkr.Position[];
  trades: Ibkr.Trade[];
  cash: Ibkr.Cash[];
};

export type FetchFlexReportOptions = {
  token: string;
  queryId: string;
  /** Injected for tests; defaults to the EDGE CORS proxy. */
  fetchImpl?: (url: string) => Promise<Response>;
  /** Poll delay in ms; pass 0 in tests. */
  delayMs?: number;
  /** Max poll attempts. */
  maxAttempts?: number;
};

/**
 * Codes meaning "still working, retry shortly": generation in progress or data not yet ready.
 * https://www.ibkrguides.com/clientportal/performanceandstatements/flex3error.htm
 */
const RETRYABLE_CODES = new Set(['1001', '1004', '1005', '1006', '1007', '1008', '1009', '1019', '1021']);

/**
 * Rate-limit / lockout codes. IBKR caps a token at 1 request/sec and 10/min, and 1025 locks the
 * token after repeated failures. Retrying extends the lockout, so these stop the flow immediately.
 */
const RATE_LIMIT_CODES = new Set(['1018', '1025']);

/**
 * Wait between SendRequest and the first GetStatement poll. SendRequest and GetStatement share
 * IBKR's 1 request/sec pacing, so the two must not fire back-to-back. Capped at `delayMs` so a
 * test passing `delayMs: 0` stays instant.
 */
const INITIAL_POLL_DELAY_MS = 1500;

/** Default fetch routes through the EDGE CORS proxy (IBKR Flex sends no CORS headers). */
const defaultFetch = (url: string): Promise<Response> => proxyFetchLegacy(new URL(url));

const tagText = (xml: string, tag: string): string | undefined =>
  xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1];

const num = (value: string | undefined): number | undefined => {
  if (value === undefined || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

type Row = Record<string, string>;

/** Flex rows are attribute-only elements; pull `<tag ... />` attributes into objects. */
const parseElements = (xml: string, tag: string): Row[] => {
  const elements: Row[] = [];
  const elementRe = new RegExp(`<${tag}\\b([^>]*?)/?>`, 'g');
  let element: RegExpExecArray | null;
  while ((element = elementRe.exec(xml))) {
    elements.push(parseAttributes(element[1]));
  }
  return elements;
};

const parseAttributes = (source: string): Row => {
  const attrs: Row = {};
  const attrRe = /(\w+)="([^"]*)"/g;
  let attr: RegExpExecArray | null;
  while ((attr = attrRe.exec(source))) {
    attrs[attr[1]] = decodeEntities(attr[2]);
  }
  return attrs;
};

const decodeEntities = (value: string): string =>
  value.includes('&')
    ? value
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
    : value;

type StatementBlock = { attrs: Row; body: string };

/** The `<FlexStatement>` blocks of a report, one per account; a document without any is treated as one block. */
const statementBlocks = (xml: string): StatementBlock[] => {
  const blocks: StatementBlock[] = [];
  const blockRe = /<FlexStatement\b([^>]*)>([\s\S]*?)<\/FlexStatement>/g;
  let block: RegExpExecArray | null;
  while ((block = blockRe.exec(xml))) {
    blocks.push({ attrs: parseAttributes(block[1]), body: block[2] });
  }
  return blocks.length > 0 ? blocks : [{ attrs: {}, body: xml }];
};

/** Rows of `tag` across every statement, each defaulting `accountId` to its statement's. */
const rows = (xml: string, tag: string): Row[] =>
  statementBlocks(xml).flatMap(({ attrs, body }) =>
    parseElements(body, tag).map((row) =>
      row.accountId || !attrs.accountId ? row : { ...row, accountId: attrs.accountId },
    ),
  );

const text = (value: string | undefined): string | undefined =>
  value === undefined || value === '' ? undefined : value;

/** Attributes shared by every row type. */
const rowFields = (row: Row) => ({
  accountId: text(row.accountId),
  conid: text(row.conid),
  isin: text(row.isin),
  listingExchange: text(row.listingExchange),
  assetCategory: text(row.assetCategory),
  subCategory: text(row.subCategory),
  description: text(row.description),
  currency: text(row.currency),
  fxRateToBase: num(row.fxRateToBase),
});

/**
 * Open Positions come at two levels of detail: one aggregate row per instrument and, when the query
 * emits lots, one row per tax lot. IBKR includes the `levelOfDetail` attribute only when that column
 * is selected — many queries omit it — so the reliable discriminator is `openDateTime`: empty on the
 * aggregate (which spans every lot) and populated on each individual lot. `levelOfDetail` still wins
 * when present, so reports that do carry it keep working.
 */
const isLotRow = (row: Row): boolean =>
  row.levelOfDetail === 'LOT' || (row.levelOfDetail !== 'SUMMARY' && Boolean(row.openDateTime));

/** The statements (one per account) a report holds, with their period and base currency. */
export const parseStatements = (xml: string): Ibkr.Statement[] =>
  statementBlocks(xml).map(({ attrs, body }) => {
    const [info] = parseElements(body, 'AccountInformation');
    const baseSummary = parseElements(body, 'CashReportCurrency').find((row) => row.currency === 'BASE_SUMMARY');
    return {
      accountId: text(attrs.accountId) ?? text(info?.accountId),
      fromDate: text(attrs.fromDate),
      toDate: text(attrs.toDate),
      baseCurrency: text(info?.currency),
      baseCash: num(baseSummary?.endingCash),
    };
  });

export const parsePositions = (xml: string): Ibkr.Position[] =>
  rows(xml, 'OpenPosition')
    // Lot rows are surfaced via parseOpenLots; keep only the aggregate row per instrument.
    .filter((row) => !isLotRow(row))
    .map((row) => ({
      ...rowFields(row),
      symbol: row.symbol,
      quantity: num(row.position) ?? 0,
      markPrice: num(row.markPrice),
      positionValue: num(row.positionValue),
      costBasis: num(row.costBasisPrice) ?? num(row.costBasisMoney),
      unrealizedPnl: num(row.fifoPnlUnrealized) ?? num(row.unrealizedPnl),
    }));

/** `BUY`/`SELL` (with suffixes such as `BUY (Ca.)`); falls back to the quantity's sign. */
const tradeSide = (row: Row): Ibkr.TradeSide => {
  const side = row.buySell?.toUpperCase() ?? '';
  if (side.startsWith('SELL')) {
    return 'sell';
  }
  if (side.startsWith('BUY')) {
    return 'buy';
  }
  return (num(row.quantity) ?? 0) < 0 ? 'sell' : 'buy';
};

export const parseTrades = (xml: string): Ibkr.Trade[] =>
  rows(xml, 'Trade').map((row) => ({
    ...rowFields(row),
    date: row.tradeDate ?? row.dateTime ?? '',
    side: tradeSide(row),
    quantity: num(row.quantity) ?? 0,
    symbol: row.symbol,
    price: num(row.tradePrice),
    commission: num(row.ibCommission),
    transactionId: text(row.transactionID),
    tradeId: text(row.tradeID),
  }));

/** `BASE_SUMMARY` is IBKR's base-currency rollup row — drop it (see {@link parseStatements}). */
export const parseCash = (xml: string): Ibkr.Cash[] =>
  rows(xml, 'CashReportCurrency')
    .filter((row) => row.currency && row.currency !== 'BASE_SUMMARY')
    .map((row) => ({ ...rowFields(row), currency: row.currency, endingCash: num(row.endingCash) ?? 0 }));

/** Open tax lots from the per-lot Open Positions rows (present only when the query emits lot detail). */
export const parseOpenLots = (xml: string): Ibkr.LotSnapshot[] =>
  rows(xml, 'OpenPosition')
    .filter(isLotRow)
    .map((row) => ({
      ...rowFields(row),
      symbol: row.symbol,
      quantity: num(row.position) ?? 0,
      acquired: text(row.openDateTime),
      costBasis: num(row.costBasisMoney),
      markPrice: num(row.markPrice),
      value: num(row.positionValue),
      unrealizedPnl: num(row.fifoPnlUnrealized) ?? num(row.unrealizedPnl),
      originatingTransactionId: text(row.originatingTransactionID),
    }));

/** Closed tax lots (realized disposals) from `<Lot>` rows in the Trades section, for capital-gains reporting. */
export const parseClosedLots = (xml: string): Ibkr.LotSnapshot[] =>
  rows(xml, 'Lot').map((row) => ({
    ...rowFields(row),
    symbol: row.symbol,
    acquired: text(row.openDateTime),
    sold: row.tradeDate ?? row.dateTime ?? '',
    quantity: num(row.quantity) ?? 0,
    costBasis: num(row.cost),
    proceeds: num(row.proceeds),
    realizedPnl: num(row.fifoPnlRealized),
    transactionId: text(row.transactionID),
    originatingTransactionId: text(row.originatingTransactionID),
  }));

/** Maps an IBKR cash-transaction `type` (and the amount's sign, for deposits) to a transaction kind. */
export const cashTransactionKind = (type: string, amount: number): Finance.TransactionKind => {
  const normalized = type.toLowerCase();
  if (normalized.startsWith('dividends') || normalized.startsWith('payment in lieu')) {
    return 'dividend';
  }
  if (normalized.includes('withholding tax')) {
    return 'tax';
  }
  if (normalized.includes('interest')) {
    return 'interest';
  }
  if (normalized.startsWith('other fees') || normalized.startsWith('commission adjustments')) {
    return 'fee';
  }
  if (normalized.startsWith('deposits')) {
    return amount < 0 ? 'withdrawal' : 'deposit';
  }
  return 'other';
};

/** Cash Transactions rows: dividends, interest, withholding tax, fees, deposits and withdrawals. */
export const parseCashTransactions = (xml: string): Ibkr.CashTransactionRow[] =>
  rows(xml, 'CashTransaction')
    // IBKR repeats the section's totals as rows without a type.
    .filter((row) => text(row.type) !== undefined && num(row.amount) !== undefined)
    .map((row) => {
      const amount = num(row.amount) ?? 0;
      return {
        ...rowFields(row),
        kind: cashTransactionKind(row.type, amount),
        type: row.type,
        date: text(row.dateTime) ?? text(row.reportDate) ?? text(row.settleDate) ?? '',
        amount,
        currency: row.currency ?? '',
        symbol: text(row.symbol),
        transactionId: text(row.transactionID),
      };
    });

/**
 * Position transfers from the Transfers section: one row per security moved in or out. `direction` gives the sign,
 * else the quantity's own. Rows that move only cash are left out, since Cash Transactions already carries them.
 */
export const parseTransfers = (xml: string): Ibkr.TransferRow[] =>
  rows(xml, 'Transfer').flatMap((row) => {
    const shares = num(row.quantity) ?? 0;
    const symbol = text(row.symbol);
    if (!symbol || shares === 0) {
      return [];
    }
    const direction = row.direction?.toUpperCase();
    const quantity = direction === 'OUT' ? -Math.abs(shares) : direction === 'IN' ? Math.abs(shares) : shares;
    const positionAmount = num(row.positionAmount);
    return [
      {
        ...rowFields(row),
        symbol,
        date: text(row.date) ?? text(row.dateTime) ?? text(row.settleDate) ?? '',
        quantity,
        price: num(row.transferPrice) ?? (positionAmount === undefined ? undefined : Math.abs(positionAmount / shares)),
        type: text(row.type),
        transactionId: text(row.transactionID),
      },
    ];
  });

/** Net asset value per account per day, in base currency, from `<EquitySummaryByReportDateInBase>`. */
export const parseEquitySummary = (xml: string): Ibkr.EquitySummaryRow[] =>
  statementBlocks(xml).flatMap(({ attrs, body }) => {
    const [info] = parseElements(body, 'AccountInformation');
    return parseElements(body, 'EquitySummaryByReportDateInBase').flatMap((row) => {
      const total = num(row.total);
      const reportDate = text(row.reportDate);
      if (total === undefined || reportDate === undefined) {
        return [];
      }
      return [
        {
          accountId: text(row.accountId) ?? text(attrs.accountId),
          currency: text(row.currency) ?? text(info?.currency),
          reportDate,
          total,
          cash: num(row.cash),
          stock: num(row.stock),
        },
      ];
    });
  });

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const rateLimitError = (code: string, message: string | undefined): Error =>
  new Error(
    `IBKR rate limit (code ${code}): ${message ?? ''} Wait a few minutes before trying again — repeated attempts extend the lockout.`.trim(),
  );

/** Enough of a non-Flex body (proxy error page, interstitial HTML) to identify it without flooding the log. */
const BODY_SNIPPET_LENGTH = 200;

const bodySnippet = (body: string): string => {
  const collapsed = body.replace(/\s+/g, ' ').trim();
  if (collapsed === '') {
    return '<empty body>';
  }
  return collapsed.length > BODY_SNIPPET_LENGTH ? `${collapsed.slice(0, BODY_SNIPPET_LENGTH)}…` : collapsed;
};

/** A header row of quoted or bare column names split by a delimiter Flex offers (comma, pipe, tab). */
const DELIMITED_HEADER = /^(?:"[^"]*"|[^",|\t]+)(?:[,|\t](?:"[^"]*"|[^",|\t]*))+$/;

/**
 * Whether a GetStatement body is a statement in a format other than XML. Every Flex XML answer — report, error or
 * "still generating" — and every proxy page starts with `<`, so text that does not is the statement itself.
 */
const nonXmlStatement = (body: string): { delimited: boolean } | undefined => {
  const content = body.replace(/^﻿/, '').trim();
  if (content === '' || content.startsWith('<')) {
    return undefined;
  }
  const [firstLine = ''] = content.split(/\r?\n/, 1);
  return { delimited: DELIMITED_HEADER.test(firstLine.trim()) };
};

/**
 * Reads a Flex response body, failing loudly on a non-2xx. The request goes through the CORS proxy,
 * which can answer with its own error page — parsing that as Flex XML yields `ErrorCode: undefined`
 * and hides the real cause, so the status and a body snippet are surfaced instead.
 */
const readFlexBody = async (response: Response, step: string): Promise<string> => {
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`IBKR ${step} HTTP ${response.status} ${response.statusText}`.trim() + `: ${bodySnippet(body)}`);
  }
  return body;
};

/**
 * Two-step Flex Web Service flow returning the raw report XML: SendRequest yields a reference code,
 * then GetStatement is polled until the report is generated (RETRYABLE_CODES and markup that is not
 * Flex XML keep polling; RATE_LIMIT_CODES and a statement delivered as CSV or text stop immediately; any other code
 * fails fast).
 *
 * Polling stays under IBKR's per-token cap (1 request/sec, 10/min): one SendRequest, a brief wait
 * to space the first poll, then a poll every `delayMs`. The default 8 polls spaced 7s span ~50s —
 * long enough for generation, slow enough to stay under the 10/min limit that otherwise locks the
 * token.
 */
export const fetchFlexReportXml = async ({
  token,
  queryId,
  fetchImpl = defaultFetch,
  delayMs = 7000,
  maxAttempts = 8,
}: FetchFlexReportOptions): Promise<string> => {
  const sendXml = await readFlexBody(
    await fetchImpl(`${FLEX_BASE_URL}.SendRequest?t=${encodeURIComponent(token)}&q=${encodeURIComponent(queryId)}&v=3`),
    'SendRequest',
  );
  if (tagText(sendXml, 'Status') !== 'Success') {
    const code = tagText(sendXml, 'ErrorCode');
    const message = tagText(sendXml, 'ErrorMessage');
    if (code && RATE_LIMIT_CODES.has(code)) {
      throw rateLimitError(code, message);
    }
    // Without a code the body was never Flex XML; the snippet is the only clue to what answered.
    throw new Error(
      code
        ? `IBKR SendRequest failed: ${code} ${message ?? ''}`.trim()
        : `IBKR SendRequest returned an unrecognized response: ${bodySnippet(sendXml)}`,
    );
  }
  const referenceCode = tagText(sendXml, 'ReferenceCode');
  if (!referenceCode) {
    throw new Error('IBKR SendRequest returned no reference code.');
  }

  // Space the first poll from SendRequest to respect IBKR's shared 1 req/sec pacing.
  await sleep(Math.min(INITIAL_POLL_DELAY_MS, delayMs));
  let lastUnrecognized: string | undefined;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const xml = await readFlexBody(
      await fetchImpl(
        `${FLEX_BASE_URL}.GetStatement?t=${encodeURIComponent(token)}&q=${encodeURIComponent(referenceCode)}&v=3`,
      ),
      'GetStatement',
    );
    if (xml.includes('<FlexQueryResponse')) {
      return xml;
    }
    // Polling again would fetch the same non-XML statement and spend the token's rate limit.
    const nonXml = nonXmlStatement(xml);
    if (nonXml) {
      throw new IbkrUnexpectedFormatError({ ...nonXml, snippet: bodySnippet(xml) });
    }
    const code = tagText(xml, 'ErrorCode');
    if (code && RATE_LIMIT_CODES.has(code)) {
      throw rateLimitError(code, tagText(xml, 'ErrorMessage'));
    }
    if (code && !RETRYABLE_CODES.has(code)) {
      throw new Error(`IBKR GetStatement failed: ${code} ${tagText(xml, 'ErrorMessage') ?? ''}`.trim());
    }
    // A body with no code is not Flex XML at all (proxy error page, interstitial). One such blip
    // mid-generation should not kill a sync that is otherwise on track, so keep polling and report
    // the last one only if every attempt is exhausted.
    if (!code) {
      lastUnrecognized = bodySnippet(xml);
    }
    // Statement is still generating; wait before the next poll (no wait after the final attempt).
    if (delayMs > 0 && attempt < maxAttempts - 1) {
      await sleep(delayMs);
    }
  }
  throw new Error(
    lastUnrecognized
      ? `IBKR Flex report never returned a statement; last response was unrecognized: ${lastUnrecognized}`
      : 'IBKR Flex report timed out while still generating; try again in about a minute.',
  );
};

/** Fetches and parses a Flex report into structured positions, trades, and cash balances. */
export const fetchFlexReport = async (options: FetchFlexReportOptions): Promise<FlexReport> => {
  const xml = await fetchFlexReportXml(options);
  return { positions: parsePositions(xml), trades: parseTrades(xml), cash: parseCash(xml) };
};
