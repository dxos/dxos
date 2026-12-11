//
// Copyright 2026 DXOS.org
//

import { type Script } from '../script.ts';

/**
 * The revenue call with nothing asked of Kai: no line names it, so no line is handed to the agent. People name the
 * space's contacts and companies the way they talk (a first name, part of a company's name, no accent), beside names
 * the space does not hold.
 */
export const SCRIPT: Script = {
  cues: [
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Thanks for joining, Lucía. Northpine is still our largest account, and Grace Liu confirmed the renewal last week.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'Okapi paid the September invoice, but Nadia Petrov was not happy after the cache incident.',
    },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Meridian is blocked on the security review. I asked Ted for the questionnaire, and Imani Castellan at Redwood Clinic is waiting on it.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'Stripe shows the Vantage payment from August. I will tell Tomas about the invoice on Monday.',
    },
  ],
  replies: {},
};
