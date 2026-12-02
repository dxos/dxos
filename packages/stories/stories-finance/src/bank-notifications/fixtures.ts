//
// Copyright 2026 DXOS.org
//

import type * as Gmail from '@dxos/plugin-google/Gmail';
import { trim } from '@dxos/util';

import { encodeBase64Url } from './message.ts';

//
// A fictional inbox of bank mail: transaction notifications from three fictional banks in three wordings (US prose,
// an EU HTML table, UK prose with ISO codes), mixed with the statements, security codes and offers banks also send.
//

const EXAMPLE_BANK = 'Example Bank <alerts@examplebank.com>';
const MUSTER_BANK = 'Muster Bank <service@musterbank.example>';
const SAMPLE_CU = 'Sample Credit Union <noreply@samplecu.example>';

type Body = { readonly type: 'text/plain' | 'text/html'; readonly content: string };

const plain = (content: string): Body => ({ type: 'text/plain', content });
const html = (content: string): Body => ({ type: 'text/html', content });

/** The Muster Bank alert layout: a heading over a table of labelled fields. */
const musterTable = (heading: string, rows: readonly (readonly [string, string])[]) =>
  html(
    [
      '<html><body style="font-family:sans-serif">',
      `<h2>${heading}</h2>`,
      '<table>',
      ...rows.map(([label, value]) => `<tr><td><b>${label}</b></td><td>${value}</td></tr>`),
      '</table>',
      '<p>Muster Bank AG &middot; This is an automated message.</p>',
      '</body></html>',
    ].join(''),
  );

type Fixture = {
  readonly id: string;
  /** Local time the message arrived, `YYYY-MM-DDTHH:MM`. */
  readonly at: string;
  readonly from: string;
  readonly subject: string;
  readonly body: Body;
};

const FIXTURES: readonly Fixture[] = [
  {
    id: 'eb-001',
    at: '2026-11-20T09:02',
    from: EXAMPLE_BANK,
    subject: 'Deposit received in checking',
    body: plain(trim`
      Example Bank

      A deposit of $2,450.00 from ACME CORP PAYROLL was received in your checking account ending in 0937 on Nov 20, 2026.

      Questions? Call the number on the back of your card.
    `),
  },
  {
    id: 'eb-002',
    at: '2026-11-21T07:30',
    from: EXAMPLE_BANK,
    subject: 'Your November statement is ready',
    body: plain(trim`
      Your statement for the card ending in 4821 is now available online.

      Statement balance: $1,482.33
      Minimum payment due: $35.00 by Dec 18, 2026
    `),
  },
  {
    id: 'mb-001',
    at: '2026-11-21T18:43',
    from: MUSTER_BANK,
    subject: 'Kartenzahlung / Card payment',
    body: musterTable('Card payment', [
      ['Amount', '-1.234,56 EUR'],
      ['Merchant', 'Elektro Markt Berlin'],
      ['Card', 'Debit card **** 7710'],
      ['Account', 'DE89 **** 3000'],
      ['Date', '21.11.2026, 18:42'],
    ]),
  },
  {
    id: 'eb-003',
    at: '2026-11-22T12:15',
    from: EXAMPLE_BANK,
    subject: 'Transfer sent',
    body: plain(trim`
      You sent $1,200.00 to JORDAN LEE from your checking account ending in 0937 on Nov 22, 2026 at 12:14 PM.

      If you did not make this transfer, contact us right away.
    `),
  },
  {
    id: 'cu-001',
    at: '2026-11-22T09:31',
    from: SAMPLE_CU,
    subject: 'Transaction alert',
    body: plain(trim`
      Cash withdrawal
      You withdrew GBP 60.00 at CASH MACHINE KINGS CROSS with card ending 5512 on 22/11/2026 at 09:30.
    `),
  },
  {
    id: 'eb-004',
    at: '2026-11-23T08:01',
    from: EXAMPLE_BANK,
    subject: 'Your Example Bank verification code',
    body: plain('Your Example Bank verification code is 482913. It expires in 10 minutes. Never share it.'),
  },
  {
    id: 'cu-002',
    at: '2026-11-23T16:20',
    from: SAMPLE_CU,
    subject: 'Refund on your card',
    body: plain(trim`
      Refund
      GBP 45.00 was refunded by RAIL EUROPE to card ending 5512 on 23/11/2026.
    `),
  },
  {
    id: 'mb-002',
    at: '2026-11-24T10:05',
    from: MUSTER_BANK,
    subject: 'Gutschrift / Incoming transfer',
    body: musterTable('Incoming transfer', [
      ['Amount', '+850,00 EUR'],
      ['Payer', 'Anna Schmidt'],
      ['Reference', 'Rent share November'],
      ['Account', 'DE89 **** 3000'],
      ['Date', '24.11.2026'],
    ]),
  },
  {
    id: 'news-001',
    at: '2026-11-24T11:00',
    from: 'Corner Roasters <hello@corner-roasters.example>',
    subject: 'Our winter blend is here: 20% off this week',
    body: plain('Taste the season. Use code WINTER for 20% off any bag, $5 shipping on orders under $30.'),
  },
  {
    id: 'eb-005',
    at: '2026-11-25T18:03',
    from: EXAMPLE_BANK,
    subject: 'ATM withdrawal',
    body: plain(trim`
      An ATM withdrawal of $200.00 was made from your checking account ending in 0937 on Nov 25, 2026 at 6:02 PM at ATM 1450 MAIN ST.
    `),
  },
  {
    id: 'cu-003',
    at: '2026-11-25T13:00',
    from: SAMPLE_CU,
    subject: 'Your new card is on its way',
    body: plain('Your replacement card ending 5512 was posted today and should arrive within 5 working days.'),
  },
  {
    id: 'eb-006',
    at: '2026-11-26T10:41',
    from: EXAMPLE_BANK,
    subject: 'Refund credited to your card',
    body: plain(trim`
      A refund of $19.99 from ACME BOOKS was credited to your card ending in 4821 on Nov 26, 2026.
    `),
  },
  {
    id: 'eb-007',
    at: '2026-11-26T15:00',
    from: EXAMPLE_BANK,
    subject: 'Earn 5% cash back this holiday season',
    body: plain('Get a $200 bonus when you spend $1,000 in the first 3 months. Terms apply.'),
  },
  {
    id: 'mb-003',
    at: '2026-11-27T09:00',
    from: MUSTER_BANK,
    subject: 'Datenschutzhinweise / Privacy notice update',
    body: html('<html><body><h2>Privacy notice update</h2><p>We have updated our privacy notice.</p></body></html>'),
  },
  {
    id: 'eb-008',
    at: '2026-11-27T19:22',
    from: EXAMPLE_BANK,
    subject: 'Zelle payment received',
    body: plain('You received $75.00 from SAM RIVERA via Zelle. It is available in your checking account now.'),
  },
  {
    id: 'cu-004',
    at: '2026-11-28T14:06',
    from: SAMPLE_CU,
    subject: 'Transaction alert',
    body: plain(trim`
      Card payment
      You spent GBP 12.50 at TESCO EXPRESS on 28/11/2026 at 14:05 with card ending 5512.
    `),
  },
  {
    id: 'eb-009',
    at: '2026-11-28T08:15',
    from: EXAMPLE_BANK,
    subject: 'Your card ending in 4821 was used',
    body: plain(trim`
      A purchase of $42.17 was made at BLUE BOTTLE COFFEE on Nov 28, 2026 at 8:14 AM with your Example Bank Visa card ending in 4821.

      If you don't recognize this transaction, call us at the number on the back of your card.
    `),
  },
  {
    id: 'mb-004',
    at: '2026-11-29T12:31',
    from: MUSTER_BANK,
    subject: 'Kartenzahlung / Card payment',
    body: musterTable('Card payment', [
      ['Amount', '-23,90 &euro;'],
      ['Merchant', 'Caf&eacute; Einstein'],
      ['Card', 'Debit card **** 7710'],
      ['Account', 'DE89 **** 3000'],
      ['Date', '29.11.2026, 12:30'],
    ]),
  },
];

const toMessage = ({ id, at, from, subject, body }: Fixture): Gmail.Message => {
  const data = encodeBase64Url(body.content);
  return {
    id,
    threadId: id,
    labelIds: ['INBOX'],
    snippet: body.content.slice(0, 100),
    internalDate: String(new Date(at).getTime()),
    payload: {
      headers: [
        { name: 'From', value: from },
        { name: 'To', value: 'me@example.com' },
        { name: 'Subject', value: subject },
        { name: 'Content-Type', value: 'multipart/alternative' },
      ],
      parts: [{ mimeType: body.type, body: { size: body.content.length, data } }],
    },
  };
};

/** A fictional mailbox of bank mail, served by `Gmail.Api.mock`: newest last, as the mock expects. */
export const bankMailDataset: Gmail.Dataset = {
  labels: [{ id: 'INBOX', type: 'system', name: 'INBOX' }],
  messages: [...FIXTURES].sort((left, right) => left.at.localeCompare(right.at)).map(toMessage),
};

/** The search a real import would run: the banks' sender addresses over the last month. */
export const BANK_QUERY =
  'from:(alerts@examplebank.com OR service@musterbank.example OR noreply@samplecu.example) newer_than:30d';
