//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { CSV_COLUMNS, toCsv, toCsvRows, toTable } from './export.ts';
import { type ParsedMessage } from './pipeline.ts';

const parsed: readonly ParsedMessage[] = [
  {
    id: 'pko-001',
    notification: {
      institution: 'PKO BP',
      kind: 'payment',
      amount: -1234.56,
      currency: 'PLN',
      counterparty: 'SKLEP "RTV", WARSZAWA',
      last4: '4417',
      accountKind: 'checking',
      date: '2026-11-26T17:41',
      description: 'Transakcja kartą',
    },
  },
  {
    id: 'rev-004',
    notification: {
      institution: 'Revolut',
      kind: 'refund',
      amount: 18.4,
      currency: 'USD',
      accountKind: 'checking',
      date: '2026-11-29',
      description: 'Refund received',
    },
  },
];

describe('toCsv', () => {
  test('writes the statement-import columns, quoting fields that need it', ({ expect }) => {
    const csv = toCsv(toCsvRows(parsed));
    expect(csv.split('\r\n')).toEqual([
      CSV_COLUMNS.join(','),
      '2026-11-26T17:41,payment,,,,-1234.56,PLN,"SKLEP ""RTV"", WARSZAWA",PKO BP Checking 4417',
      '2026-11-29,refund,,,,18.4,USD,Refund received,Revolut Checking',
      '',
    ]);
  });

  test('writes only the header when nothing parsed', ({ expect }) => {
    expect(toCsv([])).toBe('date,type,symbol,quantity,price,amount,currency,description,account\r\n');
  });
});

describe('toTable', () => {
  test('aligns columns and right-aligns amounts', ({ expect }) => {
    const lines = toTable(toCsvRows(parsed)).split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[0].startsWith('date ')).toBe(true);
    expect(lines[2]).toContain('-1234.56');
    expect(lines[3]).toContain('    18.4');
  });
});
