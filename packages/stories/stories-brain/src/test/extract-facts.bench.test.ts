//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Feed } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { type Fact } from '@dxos/echo-memory';
import { log } from '@dxos/log';
import { DEFAULT_BATCH_SIZE } from '@dxos/pipeline-conversation';
import { Message } from '@dxos/types';

import {
  FACT_STORE_FIXTURE,
  extractFactsForVariant,
  fixtureExists,
  loadFixtureMessages,
  round,
  saveFacts,
  seedFeed,
  selectVariants,
  toRelative,
  trackProgress,
  writeResults,
} from '../testing/harness/index.ts';
import { FACT_STORE_MODEL } from './defs.ts';

// Which model's extracted fact set to persist as the Phase-2 fixture (falls back to the largest).
const SAVE_MODEL = FACT_STORE_MODEL;

describe.skipIf(!fixtureExists())('extract facts to fact store (multi-model)', () => {
  test(
    'extracts facts across models, benchmarks them, and saves a fact-store fixture',
    async ({ expect }) => {
      const messages = loadFixtureMessages();
      const variants = selectVariants();
      const rows: Record<string, unknown>[] = [];
      const factsByModel = new Map<string, readonly Fact.Fact[]>();

      for (const variant of variants) {
        const builder = await new EchoTestBuilder().open();
        try {
          const { db } = await builder.createDatabase({ types: [Feed.Feed, Message.Message] });
          const feed = await seedFeed(db, messages);

          const progress = trackProgress(`extract-facts:${variant.name}`, messages.length);
          const start = performance.now();
          const { processed, facts } = await extractFactsForVariant(variant, feed, db, DEFAULT_BATCH_SIZE, () =>
            progress.advance(),
          );
          progress.done();
          const durationMs = Math.round(performance.now() - start);

          factsByModel.set(variant.name, facts);
          const predicates = new Set(facts.map((fact) => fact.assertion.predicate));
          rows.push({
            model: variant.name,
            messages: messages.length,
            durationMs,
            processed,
            facts: facts.length,
            factsPerMessage: round(facts.length / Math.max(1, processed)),
            distinctPredicates: predicates.size,
          });
          log.info('facts', { model: variant.name, processed, facts: facts.length, durationMs });
        } catch (error) {
          // One model that fails or times out must not lose the results of the others.
          log.catch(error, { model: variant.name });
          rows.push({ model: variant.name, messages: messages.length, error: String(error) });
        } finally {
          await builder.close();
        }
      }

      // Persist the chosen model's fact set (or the largest) as the Phase-2 fixture.
      const best = [...factsByModel.entries()].sort((a, b) => b[1].length - a[1].length)[0];
      const savedModel = factsByModel.has(SAVE_MODEL) ? SAVE_MODEL : best?.[0];
      const savedFacts = savedModel ? (factsByModel.get(savedModel) ?? []) : [];
      // With no model's facts to save, the fixture already there is kept.
      if (savedModel) {
        saveFacts(savedFacts, FACT_STORE_FIXTURE);
      }

      writeResults('extract-facts', {
        name: 'extract-facts',
        generatedAt: new Date().toISOString(),
        messages: messages.length,
        corpusSize: messages.length,
        savedModel,
        savedFacts: savedFacts.length,
        factStore: toRelative(FACT_STORE_FIXTURE),
        rows,
      });

      expect(rows.length).toBe(variants.length);
      expect(savedModel).toBeDefined();
    },
    60 * 60_000,
  );
});
