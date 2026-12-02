//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { classify } from './classify.ts';
import { bankMailDataset } from './fixtures.ts';
import { htmlToText, toMailText } from './message.ts';
import { parseDate, parseMoney, parseNotification, parseNumber } from './parse.ts';

const received = new Date('2026-11-30T00:00:00Z');

const mailOf = (id: string) => {
  const message = bankMailDataset.messages.find((candidate) => candidate.id === id);
  const mail = message && toMailText(message);
  if (!mail) {
    throw new Error(`No fixture ${id}.`);
  }
  return mail;
};

describe('parseNumber', () => {
  test('reads US and EU grouping', ({ expect }) => {
    expect(parseNumber('1,234.56')).toBe(1234.56);
    expect(parseNumber('1.234,56')).toBe(1234.56);
    expect(parseNumber('1 234,56')).toBe(1234.56);
    expect(parseNumber('42.17')).toBe(42.17);
    expect(parseNumber('12,50')).toBe(12.5);
    expect(parseNumber('2.450')).toBe(2450);
    expect(parseNumber('2,450')).toBe(2450);
    expect(parseNumber('200')).toBe(200);
  });
});

describe('parseMoney', () => {
  test('reads symbols and ISO codes on either side', ({ expect }) => {
    expect(parseMoney('A purchase of $42.17 was made')).toEqual({ value: 42.17, currency: 'USD' });
    expect(parseMoney('Amount: -1.234,56 EUR')).toEqual({ value: 1234.56, currency: 'EUR' });
    expect(parseMoney('Amount: -23,90 €')).toEqual({ value: 23.9, currency: 'EUR' });
    expect(parseMoney('You spent GBP 12.50 at TESCO')).toEqual({ value: 12.5, currency: 'GBP' });
    expect(parseMoney('£1,000.00 sent')).toEqual({ value: 1000, currency: 'GBP' });
    expect(parseMoney('Your code is 482913')).toBeUndefined();
  });
});

describe('parseDate', () => {
  test('reads month names, dotted and slashed dates', ({ expect }) => {
    expect(parseDate('on Nov 28, 2026 at 8:14 AM')).toBe('2026-11-28T08:14');
    expect(parseDate('on Nov 25, 2026 at 6:02 PM')).toBe('2026-11-25T18:02');
    expect(parseDate('on November 20, 2026.')).toBe('2026-11-20');
    expect(parseDate('Date: 27.11.2026, 18:42')).toBe('2026-11-27T18:42');
    expect(parseDate('on 03/11/2026 at 14:05', 'dmy')).toBe('2026-11-03T14:05');
    expect(parseDate('on 03/11/2026', 'mdy')).toBe('2026-03-11');
  });
});

describe('htmlToText', () => {
  test('flattens a table into labelled lines and decodes entities', ({ expect }) => {
    expect(
      htmlToText(
        '<h2>Card payment</h2><table><tr><td>Amount</td><td>-23,90 &euro;</td></tr></table><p>Caf&eacute;</p>',
      ),
    ).toBe('Card payment\nAmount: -23,90 €\nCafé');
  });
});

describe('classify', () => {
  test('separates transaction alerts from other bank mail', ({ expect }) => {
    expect(classify(mailOf('eb-009'))).toBe('transaction');
    expect(classify(mailOf('mb-001'))).toBe('transaction');
    expect(classify(mailOf('cu-004'))).toBe('transaction');
    expect(classify(mailOf('eb-002'))).toBe('statement');
    expect(classify(mailOf('eb-004'))).toBe('security');
    expect(classify(mailOf('eb-007'))).toBe('marketing');
    expect(classify(mailOf('news-001'))).toBe('marketing');
    expect(classify(mailOf('cu-003'))).toBe('other');
    expect(classify(mailOf('mb-003'))).toBe('other');
  });
});

describe('parseNotification', () => {
  test('Example Bank prose', ({ expect }) => {
    expect(parseNotification(mailOf('eb-009'))).toEqual({
      institution: 'Example Bank',
      kind: 'payment',
      amount: -42.17,
      currency: 'USD',
      counterparty: 'BLUE BOTTLE COFFEE',
      last4: '4821',
      accountKind: 'credit-card',
      date: '2026-11-28T08:14',
      description: 'Your card ending in 4821 was used',
    });
    expect(parseNotification(mailOf('eb-001'))).toMatchObject({ kind: 'deposit', amount: 2450, last4: '0937' });
    expect(parseNotification(mailOf('eb-003'))).toMatchObject({
      kind: 'transfer',
      amount: -1200,
      counterparty: 'JORDAN LEE',
    });
    expect(parseNotification(mailOf('eb-005'))).toMatchObject({
      kind: 'withdrawal',
      amount: -200,
      counterparty: 'ATM 1450 MAIN ST',
      date: '2026-11-25T18:02',
    });
    expect(parseNotification(mailOf('eb-006'))).toMatchObject({
      kind: 'refund',
      amount: 19.99,
      accountKind: 'credit-card',
    });
  });

  test('Muster Bank HTML table with EU numbers', ({ expect }) => {
    expect(parseNotification(mailOf('mb-001'))).toEqual({
      institution: 'Muster Bank',
      kind: 'payment',
      amount: -1234.56,
      currency: 'EUR',
      counterparty: 'Elektro Markt Berlin',
      last4: '3000',
      accountKind: 'checking',
      date: '2026-11-21T18:42',
      description: 'Kartenzahlung / Card payment',
    });
    expect(parseNotification(mailOf('mb-002'))).toMatchObject({
      kind: 'deposit',
      amount: 850,
      counterparty: 'Anna Schmidt',
    });
    expect(parseNotification(mailOf('mb-004'))).toMatchObject({
      amount: -23.9,
      currency: 'EUR',
      counterparty: 'Café Einstein',
    });
  });

  test('Sample Credit Union prose with ISO codes', ({ expect }) => {
    expect(parseNotification(mailOf('cu-004'))).toMatchObject({
      institution: 'Sample Credit Union',
      kind: 'payment',
      amount: -12.5,
      currency: 'GBP',
      counterparty: 'TESCO EXPRESS',
      last4: '5512',
      date: '2026-11-28T14:05',
    });
    expect(parseNotification(mailOf('cu-001'))).toMatchObject({ kind: 'withdrawal', amount: -60 });
    expect(parseNotification(mailOf('cu-002'))).toMatchObject({
      kind: 'refund',
      amount: 45,
      counterparty: 'RAIL EUROPE',
    });
  });

  test('reads a wording from another sender and gives up on an unknown one', ({ expect }) => {
    const forwarded = {
      from: 'me@example.com',
      subject: 'Fwd: Transaction alert',
      text: 'You spent GBP 3.20 at PRET A MANGER on 01/12/2026 with card ending 5512.',
      received,
    };
    expect(parseNotification(forwarded)).toMatchObject({ institution: 'Sample Credit Union', amount: -3.2 });
    expect(parseNotification(mailOf('eb-008'))).toBeUndefined();
  });
});
