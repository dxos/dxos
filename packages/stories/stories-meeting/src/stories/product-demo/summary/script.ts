//
// Copyright 2026 DXOS.org
//

import { type Cue, type Person, type Script } from '../script.ts';

export const MEETING_NAME = 'Billing and cache launch';

const say = (speaker: Person, text: string): Cue => ({ kind: 'say', speaker, text });

/**
 * A launch review with what a live summary must get right: two topics that cross, a date that moves, a number that is
 * corrected, a proposal that is turned down, work that is handed out, and one piece of it done before the call ends.
 * Nobody names Kai, so nothing is handed to the agent.
 */
export const CALL: readonly Cue[] = [
  say(
    'astrid',
    'Morning, everyone. Two things today: the usage billing launch, and whether cache version two is ready.',
  ),
  say('lucia', 'Billing first. The migration plan moves every account to usage pricing on the second of November.'),
  say('kofi', "That is tight for Northpine. Grace Liu needs thirty days' notice in writing before any price change."),
  say('astrid', 'Then we move it. November sixteenth, for everyone, so nobody gets special treatment.'),
  say('lucia', 'Agreed, the sixteenth. I will update the billing migration plan today.'),
  say(
    'omar',
    'One risk there. We still count storage twice when a cache entry is rewritten. June has a fix in review.',
  ),
  say('kofi', 'How big is the error?'),
  say('omar', 'About four percent. Okapi would have been overcharged six hundred dollars last month.'),
  say(
    'astrid',
    "Then nobody is billed until that fix is verified. Omar, can you check it against Okapi's September data?",
  ),
  say('omar', 'Yes. I will have numbers by Thursday.'),
  say(
    'lucia',
    'Second topic, cache version two. Nine teams are in the beta, and the hit rate went from seventy one to eighty eight percent.',
  ),
  say('omar', 'Reads are solid. What worries me is eviction. Under load it drops hot entries, and latency doubles.'),
  say('astrid', 'Does that block the release?'),
  say('omar', 'General availability, yes. But Meridian has a light load. I would turn it on for them this week.'),
  say('kofi', 'Please do. Ted Kowalski asks me about it every week.'),
  say('astrid', 'Good. Meridian gets it this week, and general availability waits for the eviction fix.'),
  say('lucia', 'Do we announce billing and the cache together, then?'),
  say('kofi', 'I would. One story is easier to sell.'),
  say(
    'astrid',
    'No, keep them apart. A price change should not hide behind a feature. Lucía, draft the billing email first.',
  ),
  say('lucia', 'Fine. Kofi gets a draft to read by Wednesday.'),
  say(
    'omar',
    'A correction from me. I just looked, and the Okapi overcharge was four hundred dollars, not six hundred.',
  ),
  say('kofi', 'Still worth a credit. I will call Nadia Petrov this afternoon.'),
  say('omar', 'And Meridian is switched on. I did it while we were talking.'),
  say('astrid', 'Perfect, one less thing. We meet again on Friday. Thanks, all.'),
];

/** The call, as the story and the track renderer read it. */
export const SCRIPT: Script = { cues: CALL, replies: {}, speakers: ['astrid', 'lucia', 'kofi', 'omar'] };
