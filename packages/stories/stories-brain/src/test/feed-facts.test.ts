//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { describe, test } from 'vitest';

import { Provider } from '@dxos/ai';
import { OllamaAiServiceLayer } from '@dxos/ai/testing';
import { Database, Feed } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import { Profile, analyze } from '@dxos/pipeline-conversation';
import { Message, Person } from '@dxos/types';

import { fixtureExists, loadFixtureMessages, seedFeed } from '../testing/harness/index.ts';
import { OLLAMA_MODEL } from './defs.ts';

// Local model served by Ollama; requires a running Ollama (`OLLAMA_ORIGINS="*" ollama serve`).
const MODEL = OLLAMA_MODEL;

describe.skipIf(!fixtureExists())('analyze over a mailbox feed fixture (Ollama gated)', () => {
  let builder: EchoTestBuilder;

  test('extracts facts from the fixture feed using a local model', async ({ expect }) => {
    builder = await new EchoTestBuilder().open();
    try {
      const messages = loadFixtureMessages();
      expect(messages.length).toBeGreaterThan(0);

      const { db } = await builder.createDatabase({
        types: [Feed.Feed, Message.Message, Person.Person],
      });
      const feed = await seedFeed(db, messages);

      const result = await Effect.gen(function* () {
        const run = yield* analyze(
          { subject: feed, feed },
          {
            profile: Profile.email,
            batchSize: 1,
            // `strict: false` because local models are unreliable at structured output.
            extract: { model: MODEL, provider: Provider.ollama.id, strict: false },
          },
        );
        const memory = yield* MemoryService.MemoryService;
        return { run, facts: yield* memory.query(MemoryQuery.facts()) };
      }).pipe(
        Effect.provide(Layer.mergeAll(Database.layer(db), MemorySqlite.layerMemory, OllamaAiServiceLayer)),
        EffectEx.runAndForwardErrors,
      );

      log.info('fact pipeline', {
        model: MODEL,
        processed: result.run.read,
        facts: result.run.facts,
        sample: result.facts.slice(0, 3).map((fact) => fact.assertion),
      });

      // Every message is processed; facts land in the store consistently with the reported count.
      expect(result.run.read).toBe(messages.length);
      expect(result.facts.length).toBe(result.run.facts);
    } finally {
      await builder.close();
    }
  }, 300_000);
});
