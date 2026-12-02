//
// Copyright 2026 DXOS.org
//

import { type MailText } from './message.ts';
import { parseMoney } from './parse.ts';

/** What a piece of bank mail is. Only `transaction` mail is parsed into ECHO. */
export type Category = 'transaction' | 'security' | 'statement' | 'marketing' | 'other';

// Polish stems carry no trailing `\b`, which JavaScript only places next to ASCII letters.
const SECURITY_SUBJECT =
  /verification code|security code|sign-in|new device|password|kod (?:weryfikacyjny|sms|autoryzac|jednorazowy)|logowani|nowe urządzenie|nowe urzadzenie|hasło|hasla|hasła/i;
// A body only gives a code away by handing it over; a footer that warns about sharing one does not.
const SECURITY_BODY =
  /\b(?:verification|security) code is\b|one-time pass(?:code|word) is\b|\bkod (?:weryfikacyjny|SMS|jednorazowy)(?: do logowania)?(?: to|:)\s*\d/i;
const STATEMENT = /\bstatement\b.*\b(?:ready|available)\b|\be-?statement\b|\bwyciąg|\bwyciag|\bzestawienie operacji/i;
const MARKETING =
  /\boffer\b|cash ?back|\bbonus\b|promotion|% off|limited time|newsletter|\bwin\b|\bpromocj|\bofert|\brabat|\bzniżk|\bznizk|\bkonkurs/i;
const TRANSACTION = new RegExp(
  [
    String.raw`\b(?:purchase|payment|spent|paid|withdrawal|withdrew|withdrawn|refund(?:ed)?|deposit|received|sent|transfer|debited|credited|charged)\b`,
    String.raw`\b(?:transakcj|płatnoś|platnos|zapłac|zaplac|wypłat|wyplat|przelew|wpływ|wplyw|wpłyn|wplyn|uznani|obciążen|obciazen|zwrot|zakup|blik|autoryzacj)`,
  ].join('|'),
  'i',
);

/**
 * Sorts bank mail by its subject and body. Security and statement mail is recognised first, since both can name an
 * amount (a statement balance) without reporting a transaction; marketing is judged by its subject, because a real
 * alert's footer often carries offer text. A transaction names an amount and a money-movement verb.
 */
export const classify = ({ subject, text }: Pick<MailText, 'subject' | 'text'>): Category => {
  if (SECURITY_SUBJECT.test(subject) || SECURITY_BODY.test(text)) {
    return 'security';
  }
  if (STATEMENT.test(subject)) {
    return 'statement';
  }
  if (MARKETING.test(subject)) {
    return 'marketing';
  }
  if (parseMoney(text) && TRANSACTION.test(`${subject}\n${text}`)) {
    return 'transaction';
  }
  return 'other';
};
