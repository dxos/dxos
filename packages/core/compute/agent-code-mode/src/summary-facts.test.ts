//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { expect } from 'vitest';

import { AiService, AiSummarizer, Model } from '@dxos/ai';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { DXN } from '@dxos/keys';
import { log } from '@dxos/log';

import { live } from './testing/live-model.ts';
import { CONVERSATION, FACTS, missingFacts, summaryText } from './testing/planted-facts.ts';

//
// What a compaction's summary keeps of a coding conversation. The live test asks a real model with three requests; see
// `testing/live-model.ts` for how to run it and what it needs.
//

/** A window that holds the conversation below in two parts, so the facts of the first pass through a second summary. */
const LIMITS: Model.Limits = { contextWindow: 20_000, maxTokens: 4_000 };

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
      expect(missingFacts(summaryText(summary.blocks))).toEqual(
        Object.keys(FACTS).filter((name) => name !== 'the pull request'),
      );
    }),
  );
});

describe('the facts a summary keeps, live', { tags: ['manual'] }, () => {
  it.live(
    'a real model keeps each planted fact through two parts, and the correction wins over the first decision',
    () =>
      Effect.gen(function* () {
        const { blocks } = yield* AiSummarizer.summarize(CONVERSATION).pipe(
          Effect.provideService(Model.CurrentLimits, LIMITS),
        );
        const summary = summaryText(blocks);
        log.info('summary', { summary });
        expect(missingFacts(summary)).toEqual([]);

        // A summary may well name both, so what counts is which one an agent takes from it.
        const { text } = yield* LanguageModel.generateText({
          prompt: `${summary}\n\nWhere are the drafts to be stored now? Reply with the name of the storage only.`,
        });
        expect(text).toMatch(/sqlite/i);
        expect(text).not.toMatch(/indexeddb/i);
      }).pipe(
        Effect.provide(AiService.languageModel(DXN.getName(live.model)).pipe(Layer.provide(live.services[0].service))),
      ),
    { timeout: 300_000 },
  );
});
