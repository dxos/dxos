//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { AiServiceTestingPreset } from '@dxos/ai/testing';
import { Database, type Feed } from '@dxos/echo';
import { type Fact, MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Profile, analyze } from '@dxos/pipeline-conversation';
import { EMAIL_EXTRACT_OPTIONS, messageToDocument } from '@dxos/pipeline-email';
import { extractDocFacts } from '@dxos/pipeline-rdf';
import { type Message } from '@dxos/types';

import { type ModelVariant } from '../models.ts';

export type MessageFactsResult = {
  readonly facts: number;
  /** Total characters of extractor input (`messageToDocument().text`) — the HTML-vs-text size signal. */
  readonly inputChars: number;
};

/**
 * Extracts facts from each message directly (no feed/store), under the variant's model, returning
 * total facts and total input characters. Used by the HTML-vs-text benchmark to compare extraction
 * over raw HTML bodies vs stripped prose for the same messages.
 */
export const extractDocFactsForMessages = (
  variant: ModelVariant,
  messages: readonly Message.Message[],
  onMessage?: () => void,
): Promise<MessageFactsResult> =>
  EffectEx.runPromise(
    Effect.gen(function* () {
      const noFacts: Fact.Fact[] = [];
      let facts = 0;
      let inputChars = 0;
      for (const message of messages) {
        const document = messageToDocument(message);
        inputChars += document.text.length;
        const extracted = yield* extractDocFacts(document, {
          ...EMAIL_EXTRACT_OPTIONS,
          model: variant.model,
          provider: variant.provider,
          strict: variant.strict,
        }).pipe(
          Effect.timeout('120 seconds'),
          Effect.catch(() => Effect.succeed(noFacts)),
        );
        facts += extracted.length;
        onMessage?.();
      }
      return { facts, inputChars };
    }).pipe(Effect.provide(AiServiceTestingPreset(variant.preset))),
  );

export type FactsRunResult = {
  readonly processed: number;
  readonly facts: readonly Fact.Fact[];
};

/**
 * Analyzes the mailbox `feed` under one model variant, as the `AnalyzeMailbox` operation does, returning the counts plus
 * the full extracted fact set (so callers can persist it as a fixture).
 */
export const extractFactsForVariant = (
  variant: ModelVariant,
  feed: Feed.Feed,
  db: Database.Database,
  batchSize = 1,
  onMessage?: () => void,
): Promise<FactsRunResult> =>
  EffectEx.runPromise(
    Effect.gen(function* () {
      let reported = 0;
      const { read: processed } = yield* analyze(
        { subject: feed, feed },
        {
          profile: Profile.email,
          batchSize,
          extract: { model: variant.model, provider: variant.provider, strict: variant.strict },
          onProgress: ({ read }) => {
            for (; reported < read; reported++) {
              onMessage?.();
            }
          },
        },
      );
      const memory = yield* MemoryService.MemoryService;
      const facts = yield* memory.query(MemoryQuery.facts());
      return { processed, facts } satisfies FactsRunResult;
    }).pipe(
      Effect.provide(
        Layer.mergeAll(Database.layer(db), MemorySqlite.layerMemory, AiServiceTestingPreset(variant.preset)),
      ),
    ),
  );
