//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { expect } from 'vitest';

import { AiModelResolver, AiService, AiSummarizer, Model } from '@dxos/ai';
import { EdgeResolver } from '@dxos/ai/protocol';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { EdgeAiHttpClient, EdgeHttpClient, createEphemeralEdgeIdentity } from '@dxos/edge-client';
import { log } from '@dxos/log';
import { type ContentBlock, Message } from '@dxos/types';

//
// What a compaction's summary keeps of a coding conversation. The live test asks the model Composer's coding agent uses:
//
//   DX_RUN_MANUAL_TESTS=1 moon run agent-code-mode:test -- src/summary-facts.test.ts
//
// Off by default: it spends an estimated $0.20 of the platform's money (three requests), and creates one throwaway
// identity on EDGE preview, from a key made in the test process and never stored. DX_EDGE_URL points it at another EDGE.
//

const EDGE_URL = process.env.DX_EDGE_URL ?? 'https://preview.dxos.network';

/** A window that holds the conversation below in two parts, so the facts of the first pass through a second summary. */
const LIMITS: Model.Limits = { contextWindow: 20_000, maxTokens: 4_000 };

/** What the agent needs to go on, by what the summary must contain. The conversation is made up. */
const FACTS = {
  'the goal': /offline/i,
  'the file': /packages\/kestrel\/src\/drafts\/draft-store\.ts/,
  'the object id': /echo:\/01JGKXQ4T7M2V9R3C8NDWZ5HAB/,
  'the pull request': /4821/,
  'the dropped approach': /background sync/i,
  'the corrected decision': /sqlite/i,
  'the open step': /draft-crash\.test\.ts/,
};

const missingFacts = (summary: string): string[] =>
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
      result: Array.from(
        { length: 24 },
        (_, line) => `src/views/panel-${index}.tsx:${line * 7 + index}: <Panel${index} title="row ${line}" />`,
      ).join('\n'),
    }),
    say('assistant', `Panel ${index} only shows drafts and does not store them, so it stays as it is.`),
  ];
};

const steps = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => step(from + index)).flat();

const CONVERSATION = [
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

const contentOf = (summary: Message.Message): string =>
  summary.blocks.map((block) => (block._tag === 'summary' ? block.content : '')).join('\n');

describe('the facts a summary keeps', () => {
  it.effect('the conversation is read in two parts, with the correction in the second', () =>
    Effect.gen(function* () {
      const requests: string[] = [];
      const summary = yield* AiSummarizer.summarize(CONVERSATION).pipe(
        Effect.provideService(Model.CurrentLimits, LIMITS),
        Effect.provide(
          ScriptedLanguageModel.layer((request) => {
            requests.push(request.text);
            return { parts: [ScriptedLanguageModel.text('Drafts go to IndexedDB, for pull request #4821.')] };
          }),
        ),
      );

      expect(requests).toHaveLength(2);
      expect(requests[0]).toContain('IndexedDB');
      expect(requests[0]).toContain('Background Sync');
      expect(requests[0]).not.toContain('SQLite');
      expect(requests[1]).toContain('SQLite');
      expect(missingFacts(requests.join('\n'))).toEqual([]);
      // The check tells a poor summary from a good one.
      expect(missingFacts(contentOf(summary))).toEqual(
        Object.keys(FACTS).filter((name) => name !== 'the pull request'),
      );
    }),
  );
});

/** Composer's own path to the model: EDGE's AI protocol. */
const liveModel = AiService.languageModel('com.google.model.gemini-4-carbon.default').pipe(
  Layer.provide(AiModelResolver.buildAiService),
  Layer.provide(EdgeResolver.make()),
  Layer.provide(
    Layer.unwrap(
      Effect.promise(async () => {
        const client = new EdgeHttpClient(EDGE_URL);
        client.setIdentity(await createEphemeralEdgeIdentity());
        return EdgeAiHttpClient.layer(() => client, { service: 'protocol' });
      }),
    ),
  ),
);

describe('the facts a summary keeps, live', { tags: ['manual'] }, () => {
  it.live(
    'a real model keeps each planted fact through two parts, and the correction wins over the first decision',
    () =>
      Effect.gen(function* () {
        const summary = contentOf(
          yield* AiSummarizer.summarize(CONVERSATION).pipe(Effect.provideService(Model.CurrentLimits, LIMITS)),
        );
        log.info('summary', { summary });
        expect(missingFacts(summary)).toEqual([]);

        // A summary may well name both, so what counts is which one an agent takes from it.
        const { text } = yield* LanguageModel.generateText({
          prompt: `${summary}\n\nWhere are the drafts to be stored now? Reply with the name of the storage only.`,
        });
        expect(text).toMatch(/sqlite/i);
        expect(text).not.toMatch(/indexeddb/i);
      }).pipe(Effect.provide(liveModel)),
    { timeout: 300_000 },
  );
});
