//
// Copyright 2026 DXOS.org
//

import type * as Gmail from '@dxos/plugin-google/Gmail';
import { trim } from '@dxos/util';

import { encodeBase64Url } from './message.ts';

//
// A fictional inbox of bank mail: transaction notifications from three fictional banks in three wordings (US prose,
// an EU HTML table, UK prose with ISO codes), and mail written in the style of PKO BP, mBank, Revolut and ING (Polish
// and English, labelled lines, SMS-like prose, HTML tables), mixed with the statements, security codes and offers
// banks also send. Every name, number and address is invented; the senders use `.example` domains.
//

const EXAMPLE_BANK = 'Example Bank <alerts@examplebank.com>';
const MUSTER_BANK = 'Muster Bank <service@musterbank.example>';
const SAMPLE_CU = 'Sample Credit Union <noreply@samplecu.example>';
const PKO = 'PKO BP <powiadomienia@pkobp.example>';
const MBANK = 'mBank <kontakt@mbank.example>';
const REVOLUT = 'Revolut <no-reply@revolut.example>';
const ING = 'ING Bank <powiadomienia@ing.example>';

type Body = { readonly type: 'text/plain' | 'text/html'; readonly content: string };

const plain = (content: string): Body => ({ type: 'text/plain', content });
const html = (content: string): Body => ({ type: 'text/html', content });

/** An alert laid out as a heading over a table of labelled fields, closed by the bank's footer. */
const fieldTable = (heading: string, rows: readonly (readonly [string, string])[], footer: string) =>
  html(
    [
      '<html><body style="font-family:sans-serif">',
      `<h2>${heading}</h2>`,
      '<table>',
      ...rows.map(([label, value]) => `<tr><td><b>${label}</b></td><td>${value}</td></tr>`),
      '</table>',
      `<p>${footer}</p>`,
      '</body></html>',
    ].join(''),
  );

/** The Muster Bank alert layout. */
const musterTable = (heading: string, rows: readonly (readonly [string, string])[]) =>
  fieldTable(heading, rows, 'Muster Bank AG &middot; This is an automated message.');

/** The ING-style alert layout. */
const ingTable = (heading: string, rows: readonly (readonly [string, string])[]) =>
  fieldTable(heading, rows, 'Wiadomość wygenerowana automatycznie. Nie odpowiadaj na nią.');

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

  //
  // PKO BP style: Polish, plain text, labelled lines with the balance after the amount.
  //
  {
    id: 'pko-001',
    at: '2026-11-26T17:42',
    from: PKO,
    subject: 'Transakcja kartą',
    body: plain(trim`
      Dzień dobry,
      informujemy o transakcji kartą.
      Karta: VISA ****4417
      Kwota: 1 234,56 PLN
      Miejsce: SKLEP RTV PRZYKŁAD WARSZAWA
      Data: 2026-11-26 17:41
      Dostępne środki: 8 210,03 PLN
      Wiadomość wygenerowana automatycznie.
    `),
  },
  {
    id: 'pko-002',
    at: '2026-11-27T06:10',
    from: PKO,
    subject: 'Wpływ na rachunek',
    body: plain(trim`
      Uznanie rachunku ...7788
      Kwota: 4 500,00 PLN
      Nadawca: FIRMA PRZYKŁADOWA SP. Z O.O.
      Tytuł: Wynagrodzenie 11/2026 zwrot kosztów
      Data: 2026-11-27
      Saldo: 12 710,03 PLN
    `),
  },
  {
    id: 'pko-003',
    at: '2026-11-28T10:16',
    from: PKO,
    subject: 'Wypłata z bankomatu',
    body: plain(
      'Wypłata z bankomatu kartą ****4417 kwota 200,00 PLN, bankomat EURONET KRAKÓW GŁÓWNY, 28.11.2026 o 10:15.',
    ),
  },
  {
    id: 'pko-004',
    at: '2026-11-28T12:00',
    from: PKO,
    subject: 'Promocja: zwrot 10% za zakupy kartą',
    body: plain('Płać kartą w grudniu i odbierz zwrot do 100 zł. Szczegóły w regulaminie promocji.'),
  },
  //
  // mBank style: Polish SMS-like prose without diacritics, everything on one line.
  //
  {
    id: 'mbank-001',
    at: '2026-11-28T08:04',
    from: MBANK,
    subject: 'Powiadomienie o transakcji',
    body: plain(
      'mBank: Autoryzacja karty *5521 na kwote 89,99 PLN w SKLEP OSIEDLOWY Z1234 K.1 WARSZAWA. Dostepne 2 345,67 PLN. 2026-11-28 08:03',
    ),
  },
  {
    id: 'mbank-002',
    at: '2026-11-29T19:21',
    from: MBANK,
    subject: 'Powiadomienie o przelewie',
    body: plain(
      'mBank: Przelew wychodzacy z rach. ...4410 na kwote 350,00 PLN do JAN PRZYKLADOWY. Tytul: czynsz. 2026-11-29 19:20',
    ),
  },
  {
    id: 'mbank-003',
    at: '2026-11-30T11:13',
    from: MBANK,
    subject: 'Powiadomienie o zwrocie',
    body: plain('mBank: Zwrot transakcji na karte *5521: 49,00 PLN od SKLEP INTERNETOWY PRZYKLAD. 2026-11-30 11:12'),
  },
  {
    id: 'mbank-004',
    at: '2026-12-01T07:00',
    from: MBANK,
    subject: 'Wyciąg za listopad 2026 jest dostępny',
    body: plain('Saldo na koniec okresu: 2 296,67 PLN. Wyciąg znajdziesz w serwisie transakcyjnym.'),
  },
  //
  // Revolut style: English prose, symbols or codes on either side, day-first month names.
  //
  {
    id: 'rev-001',
    at: '2026-11-27T13:06',
    from: REVOLUT,
    subject: 'You spent €12.50 at Corner Café',
    body: plain('You spent €12.50 at Corner Café on 27 Nov 2026 at 13:05 using card ••9012.'),
  },
  {
    id: 'rev-002',
    at: '2026-11-27T20:30',
    from: REVOLUT,
    subject: 'Money received',
    body: plain('You received PLN 250.00 from Anna Przykład. Your balance is now PLN 1,020.00.'),
  },
  {
    id: 'rev-003',
    at: '2026-11-25T09:12',
    from: REVOLUT,
    subject: 'Cash withdrawal',
    body: plain('Cash withdrawal of £100.00 at ATM LONDON BRIDGE STN on 25 Nov 2026, 09:11 with card ••9012.'),
  },
  {
    id: 'rev-004',
    at: '2026-11-29T08:00',
    from: REVOLUT,
    subject: 'Refund received',
    body: plain('Refund of $18.40 from ACME STREAMING has been added to your account.'),
  },
  {
    id: 'rev-005',
    at: '2026-11-30T16:45',
    from: REVOLUT,
    subject: 'Transfer sent',
    body: plain("You sent 1'250.00 CHF to Mark Example. It should arrive within one working day."),
  },
  {
    id: 'rev-006',
    at: '2026-11-29T14:11',
    from: REVOLUT,
    subject: 'Card transaction',
    body: plain('Purchase at GREEN GROCER LTD for EUR 23.40 on 29/11/2026 14:10, card ending 9012.'),
  },
  //
  // ING style: Polish HTML tables and prose with `zł`, dotted dates and transfer titles.
  //
  {
    id: 'ing-001',
    at: '2026-11-28T12:45',
    from: ING,
    subject: 'Płatność kartą',
    body: ingTable('Płatność kartą', [
      ['Kwota', '-45,90 zł'],
      ['Akceptant', 'DROGERIA PRZYKŁAD GDAŃSK'],
      ['Karta', '**** 3366'],
      ['Data transakcji', '28.11.2026 12:44'],
    ]),
  },
  {
    id: 'ing-002',
    at: '2026-11-29T09:30',
    from: ING,
    subject: 'Otrzymałeś przelew',
    body: plain('Na Twoje konto ...9921 wpłynął przelew 1.250,00 PLN od PIOTR PRZYKŁADOWY. Tytuł: zwrot za bilety.'),
  },
  {
    id: 'ing-003',
    at: '2026-11-29T09:40',
    from: ING,
    subject: 'Logowanie do bankowości',
    body: plain('Twój kod SMS do logowania: 551203. Nikomu go nie podawaj.'),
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

/** The search an import of this fictional mailbox runs: the banks' sender addresses over the last month. */
export const BANK_QUERY = [
  'from:(alerts@examplebank.com OR service@musterbank.example OR noreply@samplecu.example',
  'OR pkobp.example OR mbank.example OR revolut.example OR ing.example) newer_than:30d',
].join(' ');
