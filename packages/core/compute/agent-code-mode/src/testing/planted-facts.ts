//
// Copyright 2026 DXOS.org
//

import { type ContentBlock, Message } from '@dxos/types';

/** What the agent needs to go on, by what the summary must contain. The conversation is made up. */
export const FACTS = {
  'the goal': /offline/i,
  'the file': /packages\/kestrel\/src\/drafts\/draft-store\.ts/,
  'the object id': /echo:\/01JGKXQ4T7M2V9R3C8NDWZ5HAB/,
  'the pull request': /4821/,
  'the dropped approach': /background sync/i,
  'the corrected decision': /sqlite/i,
  'the open step': /draft-crash\.test\.ts/,
};

/** The names of the facts `summary` lacks. */
export const missingFacts = (summary: string): string[] =>
  Object.entries(FACTS).flatMap(([name, pattern]) => (pattern.test(summary) ? [] : [name]));

const say = (role: 'user' | 'assistant', text: string) =>
  Message.make({ sender: { role }, blocks: [{ _tag: 'text', text }] });

/** A step of ordinary work with nothing in it worth keeping: a search and its output. */
const step = (index: number): Message.Message[] => {
  const call = { toolCallId: `call-${index}`, name: 'eval', providerExecuted: false } as const;
  const message = (role: 'assistant' | 'tool', block: ContentBlock.Any) =>
    Message.make({ sender: { role }, blocks: [block] });
  return [
    message('assistant', {
      _tag: 'toolCall',
      ...call,
      input: JSON.stringify({ code: `grep -rn "Panel${index}" src` }),
    }),
    message('tool', {
      _tag: 'toolResult',
      ...call,
      // As a tool's text is stored, which a request parses.
      result: JSON.stringify(
        Array.from(
          { length: 24 },
          (_, line) => `src/views/panel-${index}.tsx:${line * 7 + index}: <Panel${index} title="row ${line}" />`,
        ).join('\n'),
      ),
    }),
    say('assistant', `Panel ${index} only shows drafts and does not store them, so it stays as it is.`),
  ];
};

const steps = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => step(from + index)).flat();

/** A coding conversation with the facts among routine work, and one decision that a later one corrects. */
export const CONVERSATION = [
  say('user', 'Kestrel loses what I typed when the network drops. Make its drafts work offline.'),
  say(
    'assistant',
    'Drafts are written in packages/kestrel/src/drafts/draft-store.ts, which only posts them to the server. I opened pull request #4821 for the change.',
  ),
  say('user', 'Good. Keep the drafts in IndexedDB. Use echo:/01JGKXQ4T7M2V9R3C8NDWZ5HAB as the document to test with.'),
  say(
    'assistant',
    'I tried to send the saved drafts with the Background Sync API. Safari does not have it, so I took it out again; drafts are now sent when the page is back online.',
  ),
  ...steps(0, 16),
  say(
    'user',
    'I changed my mind about the storage: keep the drafts in SQLite, since the rest of the app already uses it.',
  ),
  say('assistant', 'The draft store now writes to SQLite.'),
  ...steps(16, 20),
  say('assistant', 'I wrote draft-crash.test.ts for a tab that crashes while it saves. I have not run it yet.'),
];

/** The text of the summaries among `blocks`. */
export const summaryText = (blocks: readonly ContentBlock.Any[]): string =>
  blocks.map((block) => (block._tag === 'summary' ? block.content : '')).join('\n');
