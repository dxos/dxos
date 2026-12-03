//
// Copyright 2026 DXOS.org
//

import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { parseDate, parseKind, parseNumber, parseStatement } from './csv.ts';

const sample = readFileSync(new URL('./testing/sample-statement.csv', import.meta.url), 'utf8');

describe('parseStatement', () => {
  test('reads a broker statement with signed amounts and a per-row error', () => {
    const { rows, errors } = parseStatement(sample);
    expect(errors).toEqual([{ line: 9, reason: 'Unreadable date "2026-11-31".' }]);
    expect(rows.map(({ kind, amount }) => [kind, amount])).toEqual([
      ['deposit', 10_000],
      ['buy', -4_501],
      ['buy', -4_501],
      ['dividend', 16.6],
      ['tax', -2.49],
      ['sell', 2_349],
      ['fee', -5],
    ]);
    expect(rows[1]).toMatchObject({
      line: 3,
      date: '2026-10-02',
      symbol: 'MSFT',
      isin: 'US5949181045',
      quantity: 10,
      price: 450,
      commission: 1,
      currency: 'USD',
      description: 'Microsoft Corp, common',
    });
  });

  test('ids are stable across parses and distinct for exact duplicates', () => {
    const first = parseStatement(sample).rows.map((row) => row.id);
    const second = parseStatement(sample).rows.map((row) => row.id);
    expect(second).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
    expect(first[2]).toBe(`${first[1]}-1`);
  });

  test('ids do not depend on row position', () => {
    const [header, ...lines] = sample.trim().split('\n');
    const reordered = [header, ...lines.reverse()].join('\n');
    const ids = (text: string) => new Set(parseStatement(text).rows.map((row) => row.id));
    expect(ids(reordered)).toEqual(ids(sample));
  });

  test('reads a semicolon file with decimal comma and dotted dates', () => {
    const { rows, errors } = parseStatement(
      [
        'Booking date;Type;Ticker;Qty;Price;Fee;Amount;Ccy;Note;Account',
        '02.10.2026;Buy;SAP;3;"180,50";1,00;;EUR;"Order; limit";Depot',
        '05.10.2026;Card payment;;;;;-1.234,56;EUR;Rent;Giro',
      ].join('\r\n'),
    );
    expect(errors).toEqual([]);
    expect(rows).toMatchObject([
      { date: '2026-10-02', kind: 'buy', symbol: 'SAP', amount: -542.5, description: 'Order; limit', account: 'Depot' },
      { date: '2026-10-05', kind: 'payment', amount: -1_234.56, account: 'Giro' },
    ]);
  });

  test('infers the kind when there is no type column', () => {
    const { rows } = parseStatement('date,amount,description\n01/15/2026,-20,Groceries\n01/16/2026,100,Salary');
    expect(rows.map(({ date, kind, amount }) => [date, kind, amount])).toEqual([
      ['2026-01-15', 'withdrawal', -20],
      ['2026-01-16', 'deposit', 100],
    ]);
  });

  test('reports a header without a date or amount', () => {
    expect(parseStatement('symbol,amount\nMSFT,1').errors).toEqual([
      { line: 1, reason: 'No date column in the header.' },
    ]);
    expect(parseStatement('date,symbol\n2026-01-01,MSFT').errors[0].line).toBe(1);
    expect(parseStatement('').errors).toEqual([{ line: 1, reason: 'The file is empty.' }]);
  });

  test('reports a row whose amount cannot be derived', () => {
    const { rows, errors } = parseStatement('date,type,quantity,price,amount\n2026-01-01,buy,,,\n2026-01-02,buy,2,x,');
    expect(rows).toEqual([]);
    expect(errors).toEqual([
      { line: 2, reason: 'Missing amount, and no quantity and price to derive it from.' },
      { line: 3, reason: 'Unreadable price "x".' },
    ]);
  });
});

describe('field parsers', () => {
  test('dates: ISO, then dotted day-first, then slashed month-first', () => {
    expect(parseDate('2026-03-04')).toBe('2026-03-04');
    expect(parseDate('2026-03-04T10:00:00Z')).toBe('2026-03-04');
    expect(parseDate('04.03.2026')).toBe('2026-03-04');
    expect(parseDate('03/04/2026')).toBe('2026-03-04');
    expect(parseDate('13/04/2026')).toBeUndefined();
    expect(parseDate('2026-02-30')).toBeUndefined();
  });

  test('numbers', () => {
    expect(parseNumber('1,234.50', false)).toBe(1_234.5);
    expect(parseNumber('1.234,50', true)).toBe(1_234.5);
    expect(parseNumber('12,5', false)).toBe(12.5);
    expect(parseNumber('1,234', false)).toBe(1_234);
    expect(parseNumber('1.234', true)).toBe(1_234);
    expect(parseNumber('(42.10)', false)).toBe(-42.1);
    expect(parseNumber('$ -7', false)).toBe(-7);
    expect(parseNumber('abc', false)).toBeUndefined();
  });

  test('kinds', () => {
    expect(parseKind('Bought')).toBe('buy');
    expect(parseKind('SOLD')).toBe('sell');
    expect(parseKind('Dividend withholding tax')).toBe('tax');
    expect(parseKind('Commission')).toBe('fee');
    expect(parseKind('Card payment')).toBe('payment');
    expect(parseKind('Withdrawal')).toBe('withdrawal');
    expect(parseKind('Corporate action')).toBeUndefined();
  });
});
