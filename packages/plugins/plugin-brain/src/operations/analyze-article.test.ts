//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, Filter, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Fact, MemoryQuery, MemoryService, Pipeline } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import * as RdfStore from '@dxos/echo-memory/RdfStore';
import { Profile, analyzeText, forgetDeleted } from '@dxos/pipeline-conversation';
import { ScriptedExtractor } from '@dxos/pipeline-conversation/testing';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Text } from '@dxos/schema';
import { Organization, Outline, Person } from '@dxos/types';

import { ArticleInsights } from '#types';

import { loadBlocks } from '../article-text.ts';
import analyzeArticle from './analyze-article.ts';
import { queryCompactFacts } from './query-facts.ts';
import setArticleAnalysis from './set-article-analysis.ts';

const services = (ai = ScriptedLanguageModel.scriptedAiService(ScriptedExtractor.make())) =>
  Layer.mergeAll(
    TestDatabaseLayer({
      types: [
        ArticleInsights.ArticleInsights,
        Markdown.Document,
        Organization.Organization,
        Outline.Outline,
        Person.Person,
        Text.Text,
      ],
    }),
    ServiceBroker.layerRequirements(RdfStore.RdfStore).pipe(Layer.provideMerge(MemorySqlite.layerMemory)),
    ai,
  );

const setEnabled = (subject: Obj.Unknown, enabled: boolean) =>
  setArticleAnalysis.handler({ subject: Ref.make(subject), enabled });

const objectsOf = Effect.fnUntraced(function* (subject: Obj.Unknown) {
  const memory = yield* MemoryService.MemoryService;
  const facts = yield* memory.query(MemoryQuery.facts({ conversation: Fact.SourceUri.make(Profile.uriOf(subject)) }));
  return facts.map(({ assertion: { object } }) => (object.kind === 'entity' ? object.label : object.literal)).sort();
});

const DOCUMENT = '# Team\n\nOmar owns the parser.\n\nPriya owns the mailer.';

describe('AnalyzeArticle', () => {
  it.live('reads nothing until it is turned on, then the whole text, and records the run', () =>
    Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ name: 'Plan', content: DOCUMENT }));
      const run = analyzeArticle.handler({ subject: Ref.make(document) });
      expect(yield* run).toEqual({ read: 0, facts: 0, forgotten: 0 });

      yield* setEnabled(document, true);
      yield* setEnabled(document, true);
      expect(yield* Database.query(Filter.type(ArticleInsights.ArticleInsights)).run).toHaveLength(1);
      expect(yield* run).toMatchObject({ read: 2 });
      expect(yield* objectsOf(document)).toEqual(['the mailer', 'the parser']);

      const store = yield* RdfStore.RdfStore;
      const states = Pipeline.fromValues((yield* store.query(Pipeline.SPARQL)).map(({ state }) => state.value));
      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({ id: Profile.uriOf(document), name: 'Plan', status: 'done' });
      expect(states[0].stages[0].label).toBe('Read paragraphs');

      yield* setEnabled(document, false);
      expect(yield* analyzeArticle.handler({ subject: Ref.make(document), again: true })).toMatchObject({ read: 0 });
      expect(yield* objectsOf(document)).toHaveLength(2);
    }).pipe(Effect.provide(services())),
  );

  it.live('reads the items of an outline', () =>
    Effect.gen(function* () {
      const outline = yield* Database.add(
        Outline.make({ content: '- [ ] Omar owns the parser\n  - [x] Priya owns the mailer' }),
      );
      yield* setEnabled(outline, true);
      expect(yield* analyzeArticle.handler({ subject: Ref.make(outline) })).toMatchObject({ read: 2, facts: 2 });
    }).pipe(Effect.provide(services())),
  );

  it.live('two runs at once read each paragraph once', () =>
    Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ content: DOCUMENT }));
      yield* setEnabled(document, true);
      const run = analyzeArticle.handler({ subject: Ref.make(document) });
      const results = yield* Effect.all([run, run], { concurrency: 'unbounded' });
      expect(results.map(({ read }) => read).sort()).toEqual([0, 2]);
    }).pipe(Effect.provide(services())),
  );

  /** Settings another device made before the two had synced. */
  const addSettings = Effect.fnUntraced(function* (subject: Obj.Unknown, enabled: boolean) {
    const [own] = yield* Database.query(ArticleInsights.query(subject)).run;
    return yield* Database.add(
      Obj.make(ArticleInsights.ArticleInsights, { [Obj.Meta]: { keys: Obj.getMeta(own).keys }, facts: { enabled } }),
    );
  });

  /** Does `stop` once the second batch is asked for, which is never answered. */
  const stopped = (
    stop: (document: Markdown.Document) => Effect.Effect<unknown, unknown, Database.Service>,
    { kept = 25 } = {},
  ) => {
    let requests = 0;
    const respond = ScriptedExtractor.make();
    const ai = ScriptedLanguageModel.scriptedAiService((request) =>
      ++requests === 1 ? respond(request) : { parts: [ScriptedLanguageModel.text('')], delay: '30 seconds' },
    );
    return Effect.gen(function* () {
      const lines = Array.from({ length: 60 }, (_, index) => `Omar owns part ${index}.`);
      const document = yield* Database.add(Markdown.make({ content: 'Priya owns the mailer.' }));
      yield* setEnabled(document, true);
      yield* analyzeArticle.handler({ subject: Ref.make(document) });
      requests = 0;
      const text = yield* Database.load(document.content);
      Obj.update(text, (text) => void (text.content = lines.join('\n\n')));
      const fiber = yield* Effect.forkChild(analyzeArticle.handler({ subject: Ref.make(document) }));
      yield* Effect.sleep('10 millis').pipe(Effect.repeat({ until: () => requests > 1 }));
      yield* stop(document);
      expect(yield* Fiber.join(fiber)).toEqual({ read: 25, facts: 25, forgotten: 1 });
      expect(yield* objectsOf(document)).toHaveLength(kept);
    }).pipe(Effect.provide(services(ai)));
  };

  it.live('turned off while it runs, it stops and keeps the batches it has read', () =>
    stopped((document) => setEnabled(document, false)),
  );

  it.live('it stops for settings that arrive from another device while it runs', () =>
    stopped((document) => addSettings(document, false)),
  );

  it.live('it stops when the document is deleted, and leaves nothing of it', () =>
    stopped((document) => Database.remove(document), { kept: 0 }),
  );

  it.live('of settings that two devices made apart, one that says stop is enough', () =>
    Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ content: DOCUMENT }));
      const run = analyzeArticle.handler({ subject: Ref.make(document) });
      yield* setEnabled(document, true);
      const other = yield* addSettings(document, false);
      expect(yield* run).toMatchObject({ read: 0 });
      yield* setEnabled(document, true);
      expect(other.facts.enabled).toBe(true);
      expect(yield* run).toMatchObject({ read: 2 });
    }).pipe(Effect.provide(services())),
  );

  it.live('a sentence read while it was being typed leaves nothing behind once it is finished', () =>
    Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ content: 'Omar owns the par' }));
      const text = yield* Database.load(document.content);
      const write = (content: string) => Obj.update(text, (text) => void (text.content = content));
      yield* setEnabled(document, true);
      // As when the companion opens in the middle of the sentence.
      yield* analyzeArticle.handler({ subject: Ref.make(document) });
      expect(yield* objectsOf(document)).toEqual(['the par']);
      write('Omar owns the parser');
      // What was removed is what the text said before the first keystroke, which was nothing.
      yield* analyzeArticle.handler({ subject: Ref.make(document), edited: ['Omar owns the parser'], removed: [] });
      expect(yield* objectsOf(document)).toEqual(['the parser']);
    }).pipe(Effect.provide(services())),
  );

  it.live('a paragraph whose removal could not be recorded is forgotten by the next run', () =>
    Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ content: DOCUMENT }));
      yield* setEnabled(document, true);
      // As another device reads it, so that here only the edit says what was removed.
      yield* analyzeText(document, { blocks: yield* loadBlocks(document) });
      const text = yield* Database.load(document.content);
      Obj.update(text, (text) => void (text.content = 'Omar owns the parser.'));
      const memory = yield* MemoryService.MemoryService;
      const failed = yield* analyzeArticle
        .handler({ subject: Ref.make(document), edited: [], removed: ['Priya owns the mailer.'] })
        .pipe(
          Effect.provideService(MemoryService.MemoryService, {
            ...memory,
            query: () => Effect.die(new Error('Not available.')),
          }),
          Effect.exit,
        );
      expect(Exit.isFailure(failed)).toBe(true);
      expect(yield* analyzeArticle.handler({ subject: Ref.make(document), edited: [] })).toMatchObject({
        forgotten: 1,
      });
      expect(yield* objectsOf(document)).toEqual(['the parser']);
    }).pipe(Effect.provide(services())),
  );

  it.live('a paragraph removed while reading is off is forgotten once it is on again', () =>
    Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ content: DOCUMENT }));
      yield* setEnabled(document, true);
      // Read by another device, so that this one has no record of the paragraph.
      yield* analyzeText(document, { blocks: yield* loadBlocks(document) });
      yield* setEnabled(document, false);
      const text = yield* Database.load(document.content);
      Obj.update(text, (text) => void (text.content = '# Team\n\nPriya owns the mailer.'));
      const removed = ['Omar owns the parser.'];
      expect(yield* analyzeArticle.handler({ subject: Ref.make(document), edited: [], removed })).toMatchObject({
        read: 0,
        forgotten: 0,
      });
      expect(yield* objectsOf(document)).toEqual(['the mailer', 'the parser']);
      yield* setEnabled(document, true);
      yield* analyzeArticle.handler({ subject: Ref.make(document) });
      expect(yield* objectsOf(document)).toEqual(['the mailer']);
    }).pipe(Effect.provide(services())),
  );

  it.live('a paragraph that could not be read is read after the next edit', () => {
    let failing = true;
    const respond = ScriptedExtractor.make();
    const error = new AiError.AiError({
      module: 'test',
      method: 'generateText',
      reason: new AiError.RateLimitError({}),
    });
    const ai = ScriptedLanguageModel.scriptedAiService((request) => (failing ? { fail: error } : respond(request)));
    return Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ content: DOCUMENT }));
      yield* setEnabled(document, true);
      const run = (edited: string[]) => analyzeArticle.handler({ subject: Ref.make(document), edited });
      expect((yield* Effect.exit(run(['Omar owns the parser.'])))._tag).toBe('Failure');
      failing = false;
      expect(yield* run(['Priya owns the mailer.'])).toMatchObject({ read: 2 });
    }).pipe(Effect.provide(services(ai)));
  });

  it.live("a deleted document's facts are gone from the next lookup", () =>
    Effect.gen(function* () {
      const document = yield* Database.add(Markdown.make({ content: DOCUMENT }));
      yield* setEnabled(document, true);
      yield* analyzeArticle.handler({ subject: Ref.make(document) });

      yield* Database.remove(document);
      yield* forgetDeleted();
      expect((yield* queryCompactFacts({ entity: 'Omar' })).facts).toEqual([]);
    }).pipe(Effect.provide(services())),
  );
});
