//
// Copyright 2026 DXOS.org
//

import { type Reply, type Script, SPEAKERS } from '../script.ts';

/** An action item of the call: who owns it, what they will do, and by when. */
export type ActionItem = { readonly owner: string; readonly action: string; readonly due: string };

/** The two action items the call agrees, in the order they are said. */
export const ITEMS = {
  invoice: { owner: SPEAKERS.lucia, action: 'Chase the Okapi invoice', due: 'Friday' },
  call: { owner: SPEAKERS.astrid, action: 'Call Nadia Petrov about the seats', due: 'Monday' },
} as const satisfies Record<string, ActionItem>;

/** The day the call with Nadia moves to. */
export const MOVED_DUE = 'Tuesday';

/**
 * What Kai says after each request. `work` is the 5 s the process waits for the speaker to go on, then about 2 s for
 * each of Kai's steps up to the reply.
 */
export const REPLIES = {
  track: {
    text: 'Tracked both: Lucía will chase the Okapi invoice by Friday, and Astrid will call Nadia Petrov on Monday.',
    mention: 'chase the Okapi invoice',
    work: 13,
  },
  done: {
    text: 'Done. The Okapi invoice is marked complete, and the call with Nadia Petrov is still open.',
    mention: 'The Okapi invoice',
    work: 11,
  },
  move: {
    text: 'Moved. Astrid will now call Nadia Petrov on Tuesday.',
    mention: 'call Nadia Petrov',
    work: 11,
  },
} as const satisfies Record<string, Reply>;

/**
 * The revenue call cut down to its action items: two are agreed and tracked, one is completed, one is moved. Both
 * variants of the story play these lines; they differ in where Kai keeps the tasks.
 */
export const SCRIPT: Script = {
  cues: [
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Thanks for joining, Lucía. Before the board update, let us agree who does what on Okapi.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'I will chase the Okapi invoice by Friday.',
    },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'And I will call Nadia Petrov about the seats on Monday. Kai, track both of those.',
    },
    { kind: 'kai', job: 'track' },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'Good news: Okapi just confirmed the invoice is paid. Kai, mark the first one done.',
    },
    { kind: 'kai', job: 'done' },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Nadia is out on Monday. Kai, move my call with her to Tuesday.',
    },
    { kind: 'kai', job: 'move' },
  ],
  replies: REPLIES,
};
