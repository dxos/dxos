//
// Copyright 2026 DXOS.org
//

import { REPLIES, type Script } from '../script.ts';

/** The revenue call cut down to one ask: Astrid has Kai build the quarter's sales report. */
export const SCRIPT: Script = {
  cues: [
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Thanks for joining, Lucía. Before the board update I want to go through third quarter revenue.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'Sure. Northpine is still our largest account. Okapi paid the September invoice, but they dropped twelve seats.',
    },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'The Stripe receipts are all in my inbox. Kai, can you put together a report of third quarter sales by customer?',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'While that is running: Lumen Biotech signed in September, which helps.',
    },
    { kind: 'kai', job: 'report' },
  ],
  replies: { report: REPLIES.report },
};
