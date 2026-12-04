//
// Copyright 2026 DXOS.org
//

import type * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';

import { type PdfLine, buildPdf } from './pdf.ts';

//
// A fictional monthly statement from a fictional broker. The tickers are real large caps for realism; the account,
// holder and every figure are invented.
//

export const BROKER = 'Example Securities LLC';
export const ACCOUNT_NUMBER = '****4821';
export const STATEMENT_FILE_NAME = 'Example Securities - November 2026 statement.pdf';

/** The statement's activity, as the assistant should record it. */
export const STATEMENT_ROWS: readonly FinanceOperation.TransactionInput[] = [
  {
    id: 'T-1001',
    date: '2026-11-03',
    kind: 'deposit',
    amount: 10_000,
    currency: 'USD',
    description: 'ACH deposit from bank account',
  },
  {
    id: 'T-1002',
    date: '2026-11-04',
    kind: 'buy',
    amount: -4_551,
    currency: 'USD',
    symbol: 'AAPL',
    quantity: 20,
    price: 227.5,
    commission: 1,
    description: 'Bought 20 AAPL @ 227.50',
  },
  {
    id: 'T-1003',
    date: '2026-11-06',
    kind: 'buy',
    amount: -4_153,
    currency: 'USD',
    symbol: 'MSFT',
    quantity: 10,
    price: 415.2,
    commission: 1,
    description: 'Bought 10 MSFT @ 415.20',
  },
  {
    id: 'T-1004',
    date: '2026-11-12',
    kind: 'dividend',
    amount: 8.3,
    currency: 'USD',
    symbol: 'MSFT',
    description: 'MSFT cash dividend $0.83/sh',
  },
  {
    id: 'T-1005',
    date: '2026-11-14',
    kind: 'sell',
    amount: 1_159.5,
    currency: 'USD',
    symbol: 'AAPL',
    quantity: 5,
    price: 232.1,
    commission: 1,
    description: 'Sold 5 AAPL @ 232.10',
  },
  {
    id: 'T-1006',
    date: '2026-11-18',
    kind: 'buy',
    amount: -1_195,
    currency: 'USD',
    symbol: 'VTI',
    quantity: 4,
    price: 298.75,
    commission: 0,
    description: 'Bought 4 VTI @ 298.75',
  },
  {
    id: 'T-1007',
    date: '2026-11-25',
    kind: 'fee',
    amount: -5,
    currency: 'USD',
    description: 'Account maintenance fee',
  },
  {
    id: 'T-1008',
    date: '2026-11-28',
    kind: 'interest',
    amount: 2.41,
    currency: 'USD',
    description: 'Credit interest on cash balance',
  },
];

const money = (value: number) =>
  `${value < 0 ? '-' : ''}${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ACTIVITY_LABELS: Record<string, string> = {
  deposit: 'Deposit',
  buy: 'Buy',
  sell: 'Sell',
  dividend: 'Dividend',
  fee: 'Fee',
  interest: 'Interest',
};

/** A fixed-width activity row, so the figures line up in Courier. */
const activityRow = (row: FinanceOperation.TransactionInput) =>
  [
    row.date.padEnd(11),
    (row.id ?? '').padEnd(8),
    (ACTIVITY_LABELS[row.kind] ?? row.kind).padEnd(9),
    (row.symbol ?? '').padEnd(6),
    (row.quantity === undefined ? '' : String(row.quantity)).padStart(4),
    (row.price === undefined ? '' : row.price.toFixed(2)).padStart(9),
    (row.commission === undefined ? '' : row.commission.toFixed(2)).padStart(6),
    money(row.amount).padStart(11),
    `  ${row.description ?? ''}`,
  ].join(' ');

/** The statement's lines, top to bottom. */
export const statementLines = (): PdfLine[] => {
  const closing = STATEMENT_ROWS.reduce((total, row) => total + row.amount, 0);
  return [
    { text: BROKER, font: 'bold', size: 18 },
    { text: 'Member FINRA/SIPC (fictional)  -  100 Example Plaza, New York, NY 10001', size: 8, gap: 14 },
    { text: 'Monthly Account Statement', font: 'bold', size: 13, gap: 28 },
    { text: 'Statement period: November 1, 2026 - November 30, 2026', gap: 18 },
    { text: `Account number: ${ACCOUNT_NUMBER}      Account type: Individual brokerage      Base currency: USD` },
    { text: 'Account holder: Alex Example' },
    { text: 'Activity', font: 'bold', size: 12, gap: 28 },
    {
      text: 'Date        Ref      Activity  Symbol  Qty     Price   Comm.      Amount  Description',
      font: 'mono',
      size: 8,
      gap: 16,
    },
    { text: '-'.repeat(110), font: 'mono', size: 8, gap: 9 },
    ...STATEMENT_ROWS.map((row): PdfLine => ({ text: activityRow(row), font: 'mono', size: 8, gap: 12 })),
    { text: '-'.repeat(110), font: 'mono', size: 8, gap: 9 },
    { text: 'Cash summary', font: 'bold', size: 12, gap: 26 },
    { text: `Opening cash balance                 ${money(0).padStart(12)}`, font: 'mono', size: 9, gap: 16 },
    { text: `Net activity                         ${money(closing).padStart(12)}`, font: 'mono', size: 9 },
    { text: `Closing cash balance                 ${money(closing).padStart(12)}`, font: 'mono', size: 9 },
    {
      text: 'Amounts are in USD. Negative amounts are debits to the account. This statement is fictional sample data.',
      size: 7,
      gap: 30,
    },
  ];
};

/** The statement as PDF bytes. */
export const statementPdf = (): Uint8Array => buildPdf(statementLines(), { title: `${BROKER} statement` });
