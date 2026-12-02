//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { classify } from './classify.ts';
import { htmlToText, toMailText } from './mail.ts';
import { institutionOf, parseDate, parseMoney, parseNotification, parseNumber } from './parse.ts';
import { BANK_MAILS, toMessage } from './testing/index.ts';

const received = new Date('2026-11-30T00:00:00Z');

const mailOf = (id: string) => {
  const fixture = BANK_MAILS.find((candidate) => candidate.id === id);
  const mail = fixture && toMailText(toMessage(fixture));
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
    expect(parseNumber("1'250.00")).toBe(1250);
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

  test('reads Polish and Swiss formats and skips a year before the amount', ({ expect }) => {
    expect(parseMoney('Kwota: 1 234,56 PLN')).toEqual({ value: 1234.56, currency: 'PLN' });
    expect(parseMoney('Kwota: 1\u00a0234,56 PLN')).toEqual({ value: 1234.56, currency: 'PLN' });
    expect(parseMoney('Kwota: -45,90 zł')).toEqual({ value: 45.9, currency: 'PLN' });
    expect(parseMoney('na kwote 89,99 PLN w SKLEP')).toEqual({ value: 89.99, currency: 'PLN' });
    expect(parseMoney('You received PLN 250.00 from')).toEqual({ value: 250, currency: 'PLN' });
    expect(parseMoney("You sent 1'250.00 CHF to")).toEqual({ value: 1250, currency: 'CHF' });
    expect(parseMoney('przelew 1.250,00 PLN od')).toEqual({ value: 1250, currency: 'PLN' });
    expect(parseMoney('dnia 2026 123,45 PLN')).toEqual({ value: 123.45, currency: 'PLN' });
    expect(parseMoney('karty *5521 na kwote')).toBeUndefined();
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

  test('reads ISO, day-first month names, Polish months and clock words', ({ expect }) => {
    expect(parseDate('Data: 2026-11-26 17:41')).toBe('2026-11-26T17:41');
    expect(parseDate('Data: 2026-11-26T17:41:05')).toBe('2026-11-26T17:41');
    expect(parseDate('Data: 2026-11-27')).toBe('2026-11-27');
    expect(parseDate('on 27 Nov 2026 at 13:05 using')).toBe('2026-11-27T13:05');
    expect(parseDate('on 25 Nov 2026, 09:11 with')).toBe('2026-11-25T09:11');
    expect(parseDate('dnia 28 listopada 2026 o 10:15')).toBe('2026-11-28T10:15');
    expect(parseDate('dnia 3 lutego 2026')).toBe('2026-02-03');
    expect(parseDate('bankomat X, 28.11.2026 o 10:15.')).toBe('2026-11-28T10:15');
    expect(parseDate('28.11.2026 12:44')).toBe('2026-11-28T12:44');
  });

  test('takes the earliest date in the text', ({ expect }) => {
    expect(parseDate('Paid on 2026-11-20; statement due Dec 18, 2026')).toBe('2026-11-20');
    expect(parseDate('Paid Nov 20, 2026; booked 2026-11-21')).toBe('2026-11-20');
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

  test('reads Polish and Revolut-style mail', ({ expect }) => {
    for (const id of ['pko-001', 'pko-002', 'pko-003', 'mbank-001', 'mbank-002', 'mbank-003', 'ing-001', 'ing-002']) {
      expect(classify(mailOf(id)), id).toBe('transaction');
    }
    for (const id of ['rev-001', 'rev-002', 'rev-003', 'rev-004', 'rev-005', 'rev-006']) {
      expect(classify(mailOf(id)), id).toBe('transaction');
    }
    expect(classify(mailOf('pko-004'))).toBe('marketing');
    expect(classify(mailOf('mbank-004'))).toBe('statement');
    expect(classify(mailOf('ing-003'))).toBe('security');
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

  test('falls back to the common wording for a bank template miss or an unknown sender', ({ expect }) => {
    expect(parseNotification(mailOf('eb-008'))).toMatchObject({
      institution: 'Example Bank',
      kind: 'deposit',
      amount: 75,
      counterparty: 'SAM RIVERA',
    });
    const forwarded = {
      from: 'me@example.com',
      subject: 'Fwd: Transaction alert',
      text: 'You spent GBP 3.20 at PRET A MANGER on 01/12/2026 with card ending 5512.',
      received,
    };
    expect(parseNotification(forwarded)).toMatchObject({
      institution: 'example.com',
      kind: 'payment',
      amount: -3.2,
      counterparty: 'PRET A MANGER',
      last4: '5512',
      date: '2026-12-01',
    });
    expect(
      parseNotification({
        from: 'Northwind <alerts@northwind.example>',
        subject: 'Hello',
        text: 'Your balance is $5.',
        received,
      }),
    ).toBeUndefined();
  });

  test('PKO BP style: labelled Polish lines, balance and title ignored', ({ expect }) => {
    expect(parseNotification(mailOf('pko-001'))).toEqual({
      institution: 'PKO BP',
      kind: 'payment',
      amount: -1234.56,
      currency: 'PLN',
      counterparty: 'SKLEP RTV PRZYKŁAD WARSZAWA',
      last4: '4417',
      accountKind: 'checking',
      date: '2026-11-26T17:41',
      description: 'Transakcja kartą',
    });
    // The title says `zwrot`, which must not read as a refund.
    expect(parseNotification(mailOf('pko-002'))).toMatchObject({
      kind: 'deposit',
      amount: 4500,
      counterparty: 'FIRMA PRZYKŁADOWA SP. Z O.O.',
      last4: '7788',
      date: '2026-11-27',
    });
    expect(parseNotification(mailOf('pko-003'))).toMatchObject({
      kind: 'withdrawal',
      amount: -200,
      counterparty: 'EURONET KRAKÓW GŁÓWNY',
      last4: '4417',
      date: '2026-11-28T10:15',
    });
  });

  test('mBank style: one-line Polish prose without diacritics', ({ expect }) => {
    expect(parseNotification(mailOf('mbank-001'))).toMatchObject({
      institution: 'mBank',
      kind: 'payment',
      amount: -89.99,
      currency: 'PLN',
      counterparty: 'SKLEP OSIEDLOWY Z1234 K.1 WARSZAWA',
      last4: '5521',
      date: '2026-11-28T08:03',
    });
    expect(parseNotification(mailOf('mbank-002'))).toMatchObject({
      kind: 'transfer',
      amount: -350,
      counterparty: 'JAN PRZYKLADOWY',
      last4: '4410',
    });
    expect(parseNotification(mailOf('mbank-003'))).toMatchObject({
      kind: 'refund',
      amount: 49,
      counterparty: 'SKLEP INTERNETOWY PRZYKLAD',
    });
  });

  test('Revolut style: English prose with symbols and codes', ({ expect }) => {
    expect(parseNotification(mailOf('rev-001'))).toMatchObject({
      institution: 'Revolut',
      kind: 'payment',
      amount: -12.5,
      currency: 'EUR',
      counterparty: 'Corner Café',
      last4: '9012',
      date: '2026-11-27T13:05',
    });
    expect(parseNotification(mailOf('rev-002'))).toMatchObject({
      kind: 'deposit',
      amount: 250,
      currency: 'PLN',
      counterparty: 'Anna Przykład',
    });
    expect(parseNotification(mailOf('rev-003'))).toMatchObject({
      kind: 'withdrawal',
      amount: -100,
      currency: 'GBP',
      counterparty: 'ATM LONDON BRIDGE STN',
      date: '2026-11-25T09:11',
    });
    expect(parseNotification(mailOf('rev-004'))).toMatchObject({
      kind: 'refund',
      amount: 18.4,
      currency: 'USD',
      counterparty: 'ACME STREAMING',
    });
    expect(parseNotification(mailOf('rev-005'))).toMatchObject({
      kind: 'transfer',
      amount: -1250,
      currency: 'CHF',
      counterparty: 'Mark Example',
    });
    expect(parseNotification(mailOf('rev-006'))).toMatchObject({
      kind: 'payment',
      amount: -23.4,
      currency: 'EUR',
      counterparty: 'GREEN GROCER LTD',
      date: '2026-11-29T14:10',
    });
  });

  test('ING style: Polish HTML table with zł, and prose with a title', ({ expect }) => {
    expect(parseNotification(mailOf('ing-001'))).toMatchObject({
      institution: 'ING',
      kind: 'payment',
      amount: -45.9,
      currency: 'PLN',
      counterparty: 'DROGERIA PRZYKŁAD GDAŃSK',
      last4: '3366',
      date: '2026-11-28T12:44',
    });
    // The title `zwrot za bilety` is a repayment between people, not a merchant refund.
    expect(parseNotification(mailOf('ing-002'))).toMatchObject({
      kind: 'deposit',
      amount: 1250,
      counterparty: 'PIOTR PRZYKŁADOWY',
      last4: '9921',
    });
  });
});

describe('institutionOf', () => {
  test('names a known bank by name or domain, else the display name or domain', ({ expect }) => {
    expect(institutionOf('PKO Bank Polski <powiadomienia@bank.example>')).toBe('PKO BP');
    expect(institutionOf('<kontakt@mbank.example>')).toBe('mBank');
    expect(institutionOf('"Northwind Bank" <alerts@northwind.example>')).toBe('Northwind Bank');
    expect(institutionOf('alerts@northwind.example')).toBe('northwind.example');
  });
});
