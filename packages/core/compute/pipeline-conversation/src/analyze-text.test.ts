//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Database } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Fact, MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import { Organization, Person } from '@dxos/types';

import { type AnalyzeTextOptions, analyzeText, blockSource } from './analyze-text.ts';
import { forgetDeleted } from './analyze.ts';
import * as Profile from './Profile.ts';
import { ScriptedExtractor } from './testing/index.ts';
import { documentBlocks } from './text-blocks.ts';

const labelOf = (term: Fact.Term) => (term.kind === 'entity' ? (term.label ?? term.entity) : term.literal);

/** An object standing for a document, a memory, and a model that records what it is asked. */
const setup = Effect.fnUntraced(function* () {
  // Any object will do: the text is given apart from it.
  const subject = yield* Database.add(Organization.make({}));
  const requests: { text: string; system: string }[] = [];
  const state: { reply?: ScriptedLanguageModel.ScriptedTurn } = {};
  const respond = ScriptedExtractor.make((text, author) =>
    ScriptedExtractor.readSentences(text, author).map((statement) => ({ ...statement, subjectType: 'person' })),
  );
  const model = ScriptedLanguageModel.scriptedAiService((request) => {
    if (state.reply) {
      return state.reply;
    }
    requests.push({ text: request.text, system: request.system });
    return respond(request);
  });
  const memory = yield* MemoryService.MemoryService;
  const stored = memory.query(MemoryQuery.facts({ conversation: Fact.SourceUri.make(Profile.uriOf(subject)) }));
  const objects = (mentions = false) =>
    stored.pipe(
      Effect.map((facts) =>
        facts
          .filter(({ assertion }) => (assertion.predicate === 'mentions') === mentions)
          .map(({ assertion }) => labelOf(assertion.object))
          .sort(),
      ),
    );
  return {
    subject,
    requests,
    state,
    memory,
    stored,
    objects,
    run: (text: string, options: Partial<AnalyzeTextOptions> = {}) =>
      analyzeText(subject, { blocks: documentBlocks(text), ...options }).pipe(Effect.provide(model)),
  };
});

const TestLayer = () =>
  Layer.mergeAll(TestDatabaseLayer({ types: [Organization.Organization, Person.Person] }), MemorySqlite.layerMemory);

const test = <E>(name: string, body: () => Effect.Effect<void, E, Database.Service | MemoryService.MemoryService>) =>
  it.live(name, () => Effect.suspend(body).pipe(Effect.provide(TestLayer())));

const PARSER = 'Omar owns the parser.';
const MAILER = 'Priya owns the mailer.';

describe('analyzeText', () => {
  test('reads each paragraph once, with its names', () =>
    Effect.gen(function* () {
      const { run, requests, objects } = yield* setup();
      expect(yield* run(`# Team\n\n${PARSER}\n\n${MAILER}`, { title: 'Plan' })).toMatchObject({ read: 2, facts: 2 });
      expect(requests).toHaveLength(1);
      expect(requests[0].text).toContain('Title: Plan');
      expect(requests[0].text).toContain('Under "Team"');
      expect(yield* objects()).toEqual(['the mailer', 'the parser']);
      expect(yield* objects(true)).toEqual(['Omar', 'Priya']);
      expect(yield* run(`# People\n\n${MAILER}\n\n${PARSER}`)).toEqual({ read: 0, facts: 0, forgotten: 0 });
      expect(requests).toHaveLength(1);
    }));

  test('an edit seen here replaces what the paragraph said; typed back, it is read again', () =>
    Effect.gen(function* () {
      const { run, objects } = yield* setup();
      yield* run(PARSER);
      expect(yield* run(MAILER, { edited: [MAILER], removed: [PARSER] })).toMatchObject({ read: 1, forgotten: 1 });
      expect(yield* objects()).toEqual(['the mailer']);
      expect(yield* objects(true)).toEqual(['Priya']);
      yield* run(`${MAILER}\n\n${PARSER}`, { edited: [PARSER] });
      expect(yield* objects()).toEqual(['the mailer', 'the parser']);
    }));

  test('a paragraph that is only missing, as from an older copy, keeps its facts', () =>
    Effect.gen(function* () {
      const { run, objects } = yield* setup();
      yield* run(`${PARSER}\n\n${MAILER}`);
      expect(yield* run(PARSER)).toMatchObject({ forgotten: 0 });
      expect(yield* objects()).toEqual(['the mailer', 'the parser']);
    }));

  test('a paragraph removed in one place and still there in another keeps its facts', () =>
    Effect.gen(function* () {
      const { run, objects } = yield* setup();
      yield* run(PARSER);
      expect(yield* run(PARSER, { removed: [PARSER] })).toMatchObject({ forgotten: 0 });
      expect(yield* objects()).toEqual(['the parser']);
    }));

  test('a run after typing reads only the paragraphs edited here', () =>
    Effect.gen(function* () {
      const { run, objects } = yield* setup();
      expect(yield* run(`${PARSER}\n\n${MAILER}`, { edited: [MAILER] })).toMatchObject({ read: 1 });
      expect(yield* objects()).toEqual(['the mailer']);
    }));

  test('an outage does not keep the facts of a removed paragraph', () =>
    Effect.gen(function* () {
      const { run, state, objects } = yield* setup();
      yield* run(PARSER);
      state.reply = {
        fail: new AiError.AiError({ module: 'test', method: 'generateText', reason: new AiError.RateLimitError({}) }),
      };
      const exit = yield* Effect.exit(run(MAILER, { removed: [PARSER] }));
      expect(exit._tag).toBe('Failure');
      expect(yield* objects()).toEqual([]);
    }));

  test('a reply with no facts payload is tried three times, then given up on', () =>
    Effect.gen(function* () {
      const { run, state } = yield* setup();
      state.reply = { parts: [ScriptedLanguageModel.text('I cannot do that.')] };
      const totals: number[] = [];
      for (let index = 0; index < 4; index++) {
        yield* run(PARSER, { onProgress: ({ read, total }) => read === 0 && totals.push(total) });
      }
      expect(totals).toEqual([1, 1, 1, 0]);
    }));

  test('a model that answers nothing usable is asked for a few paragraphs, not for all of them', () =>
    Effect.gen(function* () {
      const { run, state } = yield* setup();
      let asked = 0;
      state.reply = { parts: [ScriptedLanguageModel.text('I cannot do that.')] };
      const reply = state.reply;
      Object.defineProperty(state, 'reply', { get: () => (asked++, reply) });
      const text = Array.from({ length: 25 }, (_, index) => `Omar owns part ${index}.`).join('\n\n');
      expect((yield* Effect.exit(run(text)))._tag).toBe('Failure');
      expect(asked).toBeLessThan(25);
    }));

  test('"we" in a document has no known speaker, so nothing is said of it', () =>
    Effect.gen(function* () {
      const { run, requests, objects } = yield* setup();
      yield* run('We own the parser.');
      expect(requests[0].system).toContain('author is not known');
      expect(yield* objects()).toEqual([]);
    }));

  test('a deleted document is forgotten without a run, and one that is only missing is not', () =>
    Effect.gen(function* () {
      const { subject, run, objects, memory, stored } = yield* setup();
      yield* run(PARSER);
      const elsewhere = 'echo://BQKOV2IMC7JHY4RAYL2TSJPEYY2MTBF65/01MASSPD45BQV3233WJSWEHSGY';
      const [fact] = yield* stored;
      const source = Fact.SourceUri.make(`${elsewhere}#1`);
      const conversation = Fact.SourceUri.make(elsewhere);
      yield* memory.put([{ ...fact, graph: undefined, attribution: { ...fact.attribution, source, conversation } }]);
      expect(yield* forgetDeleted()).toBe(0);
      yield* Database.remove(subject);
      expect(yield* forgetDeleted()).toBe(1);
      expect(yield* objects()).toEqual([]);
      expect(yield* memory.query(MemoryQuery.facts({ conversation }))).toHaveLength(1);
      expect(yield* forgetDeleted()).toBe(0);
    }));

  test('all of it can be read again, also a paragraph that had no facts', () =>
    Effect.gen(function* () {
      const { run, requests, objects } = yield* setup();
      const text = `${PARSER}\n\nNothing here.`;
      yield* run(text);
      expect(yield* run(text, { again: true })).toMatchObject({ read: 2 });
      expect(requests).toHaveLength(2);
      expect(yield* objects()).toEqual(['the parser']);
    }));

  test('of two readings of a paragraph made apart, the newer stays', () =>
    Effect.gen(function* () {
      const { subject, run, memory, stored, requests } = yield* setup();
      yield* run(PARSER);
      const facts = yield* stored;
      const older = facts.map((fact) => ({
        ...fact,
        recordedAt: '2020-01-01T00:00:00.000Z',
        id: Fact.FactId.make(''),
      }));
      yield* memory.put(older.map((fact) => ({ ...fact, graph: undefined })));
      expect((yield* stored).length).toBeGreaterThan(facts.length);
      yield* run(PARSER);
      const kept = yield* stored;
      expect(kept).toHaveLength(facts.length);
      expect(kept.every(({ recordedAt }) => recordedAt !== '2020-01-01T00:00:00.000Z')).toBe(true);
      expect(kept[0].attribution.source).toBe(blockSource(subject, PARSER));
      expect(requests).toHaveLength(1);

      yield* memory.put(older.map((fact) => ({ ...fact, graph: undefined })));
      yield* run('', { removed: [PARSER] });
      expect(yield* stored).toEqual([]);
    }));

  test('a model that answers nothing usable is given up on also where what is unread is scattered', () =>
    Effect.gen(function* () {
      const { run, state } = yield* setup();
      const lines = Array.from({ length: 10 }, (_, index) => `Omar owns part ${index}.`);
      const even = lines.filter((_, index) => index % 2 === 0);
      yield* run(lines.join('\n\n'), { edited: even });
      let asked = 0;
      const reply = { parts: [ScriptedLanguageModel.text('I cannot do that.')] };
      Object.defineProperty(state, 'reply', { get: () => (asked++, reply) });
      expect((yield* Effect.exit(run(lines.join('\n\n'))))._tag).toBe('Failure');
      // Three paragraphs, each asked for twice, and the getter is read twice for each request.
      expect(asked).toBe(12);
    }));
});
