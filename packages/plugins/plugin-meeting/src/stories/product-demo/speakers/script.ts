//
// Copyright 2026 DXOS.org
//

import { type Script } from '../script.ts';

/**
 * The opening of the revenue call, before anyone asks Kai for anything: the first four lines of the product demo's
 * tracks, which `/product-demo/speakers/timeline.json` puts on those tracks' clock. No line names Kai, so nothing is
 * handed to the agent.
 */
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
      text: 'Sure. Northpine is still our largest account, and Grace Liu confirmed the renewal last week.',
    },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Good. What about Okapi? Nadia Petrov was not happy after the cache incident.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'Okapi paid the September invoice, but they dropped twelve seats. Lumen Biotech signed, which helps.',
    },
  ],
  replies: {},
};
