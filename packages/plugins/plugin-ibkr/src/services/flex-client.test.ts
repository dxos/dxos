//
// Copyright 2026 DXOS.org
//

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'vitest';

import { IbkrUnexpectedFormatError } from '../errors.ts';
import {
  cashTransactionKind,
  fetchFlexReport,
  parseCash,
  parseCashTransactions,
  parseClosedLots,
  parseEquitySummary,
  parseOpenLots,
  parsePositions,
  parseStatements,
  parseTrades,
  parseTransfers,
} from './flex-client.ts';

const xml = readFileSync(fileURLToPath(new URL('./__fixtures__/flex-report.xml', import.meta.url)), 'utf8');

// What GetStatement answers for a query whose delivery format is CSV: one header row per section.
const csv = readFileSync(fileURLToPath(new URL('./__fixtures__/flex-report.csv', import.meta.url)), 'utf8');

// A report that DOES carry the optional levelOfDetail column, to prove it still wins when present.
const levelOfDetailXml = `<FlexQueryResponse><FlexStatements count="1"><FlexStatement>
<OpenPositions>
<OpenPosition levelOfDetail="SUMMARY" currency="USD" symbol="ZETA" position="15" costBasisMoney="2400" />
<OpenPosition levelOfDetail="LOT" currency="USD" symbol="ZETA" position="10" costBasisMoney="1500" openDateTime="20240115" />
<OpenPosition levelOfDetail="LOT" currency="USD" symbol="ZETA" position="5" costBasisMoney="900" openDateTime="20250820" />
</OpenPositions>
</FlexStatement></FlexStatements></FlexQueryResponse>`;

describe('flex parsers', () => {
  test('parsePositions returns one aggregate row per instrument, excluding lot rows', ({ expect }) => {
    const positions = parsePositions(xml);
    expect(positions.map((position) => [position.accountId, position.symbol])).toEqual([
      ['U0000001', 'ACME'],
      ['U0000001', 'GLBX'],
      ['U0000001', 'BOLT'],
      ['U0000002', 'ACME'],
    ]);
    expect(positions[0]).toMatchObject({ symbol: 'ACME', quantity: 15, unrealizedPnl: 600, currency: 'USD' });
    expect(positions[1]).toMatchObject({
      symbol: 'GLBX',
      quantity: 8,
      currency: 'EUR',
      fxRateToBase: 1.1,
      conid: '1000002',
      isin: 'IE0000000022',
      listingExchange: 'IBIS',
      assetCategory: 'STK',
      subCategory: 'ETF',
    });
  });

  test("rows without an accountId inherit their statement's", ({ expect }) => {
    expect(parsePositions(xml)[3].accountId).toBe('U0000002');
    expect(parseCash(xml).filter((entry) => entry.accountId === 'U0000002')).toHaveLength(1);
  });

  test('parseOpenLots returns each lot via openDateTime even when levelOfDetail is absent', ({ expect }) => {
    const lots = parseOpenLots(xml);
    expect(lots).toHaveLength(5);
    expect(lots[0]).toMatchObject({
      symbol: 'ACME',
      quantity: 10,
      acquired: '20240115;120000',
      costBasis: 1500,
      originatingTransactionId: '5001',
      conid: '1000001',
    });
    expect(lots[2]).toMatchObject({ symbol: 'GLBX', quantity: 8, acquired: '20250610;100000' });
    expect(lots[3]).toMatchObject({ symbol: 'BOLT', listingExchange: 'NYSE', isin: 'US0000000039' });
  });

  test('levelOfDetail wins when present: SUMMARY is the aggregate, LOT rows are lots', ({ expect }) => {
    expect(parsePositions(levelOfDetailXml)).toHaveLength(1);
    expect(parsePositions(levelOfDetailXml)[0]).toMatchObject({ symbol: 'ZETA', quantity: 15, costBasis: 2400 });
    expect(parseOpenLots(levelOfDetailXml)).toHaveLength(2);
  });

  test('parseTrades maps date/side/quantity/price/ids and ignores closed <Lot> rows', ({ expect }) => {
    const trades = parseTrades(xml);
    expect(trades).toHaveLength(2);
    expect(trades[0]).toMatchObject({ symbol: 'ACME', side: 'buy', transactionId: '5001', tradeId: '7001' });
    expect(trades[1]).toMatchObject({ symbol: 'WIDG', side: 'sell', quantity: -4, price: 200, commission: -1 });
  });

  test('parseTrades falls back to the quantity sign when buySell is absent', ({ expect }) => {
    const trades = parseTrades('<Trades><Trade symbol="ZETA" tradeDate="20260101" quantity="-2" /></Trades>');
    expect(trades[0]).toMatchObject({ side: 'sell', accountId: undefined, conid: undefined });
  });

  test('parseClosedLots returns realized disposals for tax reporting', ({ expect }) => {
    const closed = parseClosedLots(xml);
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({
      symbol: 'WIDG',
      acquired: '20240301',
      sold: '20260521',
      proceeds: 804.8,
      costBasis: 700,
      realizedPnl: 104.8,
      transactionId: '5010',
      originatingTransactionId: '4999',
    });
  });

  test('parseCash returns per-currency balances and skips BASE_SUMMARY', ({ expect }) => {
    expect(parseCash(xml).map(({ accountId, currency, endingCash }) => ({ accountId, currency, endingCash }))).toEqual([
      { accountId: 'U0000001', currency: 'USD', endingCash: 1234.56 },
      { accountId: 'U0000001', currency: 'EUR', endingCash: 789.01 },
      { accountId: 'U0000002', currency: 'USD', endingCash: 500 },
    ]);
  });

  test('parseStatements reads each account, its period, base currency and base cash', ({ expect }) => {
    expect(parseStatements(xml)).toEqual([
      { accountId: 'U0000001', fromDate: '20250101', toDate: '20251231', baseCurrency: 'USD', baseCash: 2102.47 },
      { accountId: 'U0000002', fromDate: '20250101', toDate: '20251231', baseCurrency: 'USD', baseCash: 500 },
    ]);
  });

  test('parseCashTransactions maps IBKR types to transaction kinds', ({ expect }) => {
    const rows = parseCashTransactions(xml);
    expect(rows.map((row) => [row.accountId, row.kind, row.amount, row.transactionId])).toEqual([
      ['U0000001', 'dividend', 12.5, '6001'],
      ['U0000001', 'tax', -1.88, '6002'],
      ['U0000001', 'interest', 3.21, '6003'],
      ['U0000001', 'deposit', 1000, '6004'],
      ['U0000001', 'fee', -10, '6005'],
      ['U0000002', 'withdrawal', -200, '6101'],
    ]);
    expect(rows[0]).toMatchObject({ symbol: 'ACME', conid: '1000001', date: '20250315;202000', currency: 'USD' });
  });

  test('parseTransfers reads position transfers, signed by direction, and skips cash-only rows', ({ expect }) => {
    const rows = parseTransfers(`<Transfers>
<Transfer accountId="U0000001" currency="EUR" fxRateToBase="1.1" assetCategory="STK" symbol="GLBX" conid="1000002" listingExchange="IBIS" date="20251120" type="FOP" direction="IN" quantity="827" transferPrice="50" positionAmount="41350" cashTransfer="0" transactionID="8001" />
<Transfer accountId="U0000001" currency="USD" assetCategory="STK" symbol="ACME" conid="1000001" dateTime="20251121;120000" type="ACATS" direction="OUT" quantity="2" positionAmount="-400" transactionID="8002" />
<Transfer accountId="U0000001" currency="USD" assetCategory="CASH" date="20251122" type="INTERNAL" direction="IN" quantity="0" cashTransfer="500" transactionID="8003" />
</Transfers>`);
    expect(rows.map((row) => [row.symbol, row.date, row.quantity, row.price, row.type, row.transactionId])).toEqual([
      ['GLBX', '20251120', 827, 50, 'FOP', '8001'],
      ['ACME', '20251121;120000', -2, 200, 'ACATS', '8002'],
    ]);
    expect(rows[0]).toMatchObject({ accountId: 'U0000001', conid: '1000002', currency: 'EUR', fxRateToBase: 1.1 });
    expect(parseTransfers(xml)).toEqual([]);
  });

  test('cashTransactionKind covers the remaining IBKR types', ({ expect }) => {
    expect(cashTransactionKind('Payment In Lieu Of Dividends', 4)).toBe('dividend');
    expect(cashTransactionKind('Broker Interest Paid', -2)).toBe('interest');
    expect(cashTransactionKind('Commission Adjustments', -1)).toBe('fee');
    expect(cashTransactionKind('Bond Interest Received', 5)).toBe('interest');
    expect(cashTransactionKind('Something New', 5)).toBe('other');
  });

  test('parseEquitySummary returns NAV per account per report date', ({ expect }) => {
    expect(parseEquitySummary(xml)).toEqual([
      { accountId: 'U0000001', currency: 'USD', reportDate: '20251230', total: 9390, cash: 2090, stock: 7300 },
      { accountId: 'U0000001', currency: 'USD', reportDate: '20251231', total: 9542.47, cash: 2102.47, stock: 7440 },
    ]);
  });

  test('parsers tolerate a report with none of the optional sections or attributes', ({ expect }) => {
    const bare =
      '<FlexQueryResponse><FlexStatements count="1"><FlexStatement></FlexStatement></FlexStatements></FlexQueryResponse>';
    expect(parseStatements(bare)).toEqual([
      { accountId: undefined, fromDate: undefined, toDate: undefined, baseCurrency: undefined, baseCash: undefined },
    ]);
    expect(parseCashTransactions(bare)).toEqual([]);
    expect(parseEquitySummary(bare)).toEqual([]);
  });
});

describe('fetchFlexReport', () => {
  test('sends request, polls past 1019, then parses', async ({ expect }) => {
    const calls: string[] = [];
    const fetchImpl = async (url: string): Promise<Response> => {
      calls.push(url);
      if (url.includes('SendRequest')) {
        return new Response(
          '<FlexStatementResponse><Status>Success</Status><ReferenceCode>REF1</ReferenceCode></FlexStatementResponse>',
        );
      }
      // First GetStatement: still generating; second: the report.
      if (calls.filter((call) => call.includes('GetStatement')).length === 1) {
        return new Response(
          '<FlexStatementResponse><Status>Warn</Status><ErrorCode>1019</ErrorCode><ErrorMessage>Statement generation in progress</ErrorMessage></FlexStatementResponse>',
        );
      }
      return new Response(xml);
    };

    const report = await fetchFlexReport({ token: 't', queryId: 'q', fetchImpl, delayMs: 0 });
    expect(report.positions).toHaveLength(4);
    expect(report.trades).toHaveLength(2);
    expect(report.cash).toHaveLength(3);
    expect(calls[0]).toContain('SendRequest');
    expect(calls.filter((call) => call.includes('GetStatement'))).toHaveLength(2);
  });

  test('throws a clear error when SendRequest fails', async ({ expect }) => {
    const fetchImpl = async (): Promise<Response> =>
      new Response(
        '<FlexStatementResponse><Status>Fail</Status><ErrorCode>1003</ErrorCode><ErrorMessage>Statement could not be generated</ErrorMessage></FlexStatementResponse>',
      );
    await expect(fetchFlexReport({ token: 't', queryId: 'q', fetchImpl, delayMs: 0 })).rejects.toThrow(/1003/);
  });

  test('stops without retrying on a rate-limit/lockout code', async ({ expect }) => {
    let calls = 0;
    const fetchImpl = async (): Promise<Response> => {
      calls++;
      return new Response(
        '<FlexStatementResponse><Status>Warn</Status><ErrorCode>1025</ErrorCode><ErrorMessage>Too many failed attempts. Please review your configuration.</ErrorMessage></FlexStatementResponse>',
      );
    };
    await expect(fetchFlexReport({ token: 't', queryId: 'q', fetchImpl, delayMs: 0 })).rejects.toThrow(/rate limit/i);
    // SendRequest returns the lockout — never proceeds to polling.
    expect(calls).toBe(1);
  });

  test('surfaces the status and body when the proxy answers with a non-2xx', async ({ expect }) => {
    const fetchImpl = async (): Promise<Response> =>
      new Response('<html><body>502 Bad Gateway</body></html>', { status: 502, statusText: 'Bad Gateway' });
    await expect(fetchFlexReport({ token: 't', queryId: 'q', fetchImpl, delayMs: 0 })).rejects.toThrow(
      /SendRequest HTTP 502 Bad Gateway: .*502 Bad Gateway/,
    );
  });

  test('keeps polling past a body that is not Flex XML', async ({ expect }) => {
    const calls: string[] = [];
    const fetchImpl = async (url: string): Promise<Response> => {
      calls.push(url);
      if (url.includes('SendRequest')) {
        return new Response(
          '<FlexStatementResponse><Status>Success</Status><ReferenceCode>REF1</ReferenceCode></FlexStatementResponse>',
        );
      }
      // First GetStatement: a proxy interstitial with no ErrorCode; second: the report.
      if (calls.filter((call) => call.includes('GetStatement')).length === 1) {
        return new Response('<html><body>Access Denied</body></html>');
      }
      return new Response(xml);
    };

    const report = await fetchFlexReport({ token: 't', queryId: 'q', fetchImpl, delayMs: 0 });
    expect(report.positions).toHaveLength(4);
    expect(calls.filter((call) => call.includes('GetStatement'))).toHaveLength(2);
  });

  test('reports the last unrecognized body when every poll is exhausted', async ({ expect }) => {
    const fetchImpl = async (url: string): Promise<Response> =>
      url.includes('SendRequest')
        ? new Response(
            '<FlexStatementResponse><Status>Success</Status><ReferenceCode>REF1</ReferenceCode></FlexStatementResponse>',
          )
        : new Response('<html><body>Access Denied</body></html>');

    await expect(fetchFlexReport({ token: 't', queryId: 'q', fetchImpl, delayMs: 0, maxAttempts: 2 })).rejects.toThrow(
      /unrecognized: .*Access Denied/,
    );
  });

  // SendRequest succeeds, then every GetStatement answers `statement`; counts the polls made.
  const fetchStatement = (statement: string) => {
    const polls: string[] = [];
    const fetchImpl = async (url: string): Promise<Response> => {
      if (url.includes('SendRequest')) {
        return new Response(
          '<FlexStatementResponse><Status>Success</Status><ReferenceCode>REF1</ReferenceCode></FlexStatementResponse>',
        );
      }
      polls.push(url);
      return new Response(statement);
    };
    return { polls, result: fetchFlexReport({ token: 't', queryId: 'q', fetchImpl, delayMs: 0 }) };
  };

  test('a statement delivered as CSV fails at once, naming the query setting to change', async ({ expect }) => {
    const { polls, result } = fetchStatement(csv);
    const error = await result.catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(IbkrUnexpectedFormatError);
    expect(error).toMatchObject({
      name: 'IbkrUnexpectedFormatError',
      message: expect.stringMatching(/deliver CSV.*format to XML in Flex Queries → Delivery Configuration/),
    });
    expect(String(error)).not.toMatch(/never returned a statement/);
    expect(polls).toHaveLength(1);
  });

  test('a CSV statement is recognized behind a byte-order mark and with unquoted or piped columns', async ({
    expect,
  }) => {
    for (const statement of [
      `﻿${csv}`,
      'ClientAccountID,CurrencyPrimary,Cash\nU0000001,USD,12500.5\n',
      'ClientAccountID|CurrencyPrimary|Cash\nU0000001|USD|12500.5\n',
    ]) {
      const { polls, result } = fetchStatement(statement);
      await expect(result).rejects.toThrow(/deliver CSV/);
      expect(polls).toHaveLength(1);
    }
  });

  test('other non-XML text also stops the polls and quotes what arrived', async ({ expect }) => {
    const { polls, result } = fetchStatement('Statement for U0000001\nGenerated 2026-12-05\n');
    await expect(result).rejects.toThrow(/other than XML: Statement for U0000001.*format to XML/);
    expect(polls).toHaveLength(1);
  });
});
