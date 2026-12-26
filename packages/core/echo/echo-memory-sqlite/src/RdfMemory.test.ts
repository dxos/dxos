//
// Copyright 2026 DXOS.org
//

import * as SqliteClient from '@effect/sql-sqlite-node/SqliteClient';
import { describe, expect, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as TestClock from 'effect/testing/TestClock';

import {
  Fact,
  Graph,
  Mapping,
  MemoryQuery,
  MemoryService,
  Pipeline,
  RdfStore,
  Subscription,
  Trig,
} from '@dxos/echo-memory';
import { QuadStore } from '@dxos/sparql-sqlite/async';

import * as LocalRdfStore from './LocalRdfStore.ts';
import * as RdfMemory from './RdfMemory.ts';

const START = Date.parse('2027-01-04T09:00:00.000Z');

const said = (id: string, speaker: string, object: string): Fact.Fact =>
  Fact.make({
    id,
    assertion: {
      subject: { kind: 'entity', entity: speaker },
      predicate: 'works on',
      object: { kind: 'entity', entity: object },
    },
    factuality: { value: 'CT+', polarity: '+' },
    attribution: { agent: speaker, source: `chat:general/${id}`, generatedAtTime: new Date(START).toISOString() },
    recordedAt: new Date(START).toISOString(),
    extractor: { id: 'test', model: 'none', version: '1' },
    sourceHash: id,
  });

const CHAT = Fact.SourceUri.make('chat:general');
const MAIL = Fact.SourceUri.make('mail:thread');
const M1 = Fact.SourceUri.make('chat:general/m1');
const M2 = Fact.SourceUri.make('chat:general/m2');

/** A fact as extraction stores it: from one message of a conversation, in a graph named by its provenance. */
const read = (source: Fact.SourceUri, object: string, conversation = CHAT, predicate = 'works on'): Fact.Fact[] => {
  const fact = said(object, 'dima', object);
  return Graph.assign([
    {
      ...fact,
      assertion: { ...fact.assertion, predicate, quote: `I work on ${object}` },
      attribution: { ...fact.attribution, source, conversation },
    },
  ]);
};

const objects = (facts: readonly Fact.Fact[]) => facts.map(({ assertion }) => Fact.termValue(assertion.object)).sort();
const WATCH = Subscription.SubscriptionId.make('watch');

/** A replica: a memory over its own private database and the shared log, so each replica's store starts empty. */
const openReplica = (log?: QuadStore.QuadLog) =>
  Layer.build(
    RdfMemory.layer.pipe(
      Layer.provideMerge(LocalRdfStore.layer({ log })),
      Layer.provide(SqliteClient.layer({ filename: ':memory:' })),
    ),
  ).pipe(Effect.map((context) => ({ memory: Context.get(context, MemoryService.MemoryService), context })));

/** A store of its own that no memory is open over yet. */
const openStore = (log?: QuadStore.QuadLog) =>
  Layer.build(LocalRdfStore.layer({ log }).pipe(Layer.provide(SqliteClient.layer({ filename: ':memory:' })))).pipe(
    Effect.map(Context.get(RdfStore.RdfStore)),
  );

const ids = (facts: readonly Fact.Fact[]) => facts.map(({ id }) => id).sort();

/** Lets the replicas' follower fibers run. */
const settle = Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));

describe('RdfMemory', () => {
  it.effect('an empty store rebuilds the memory from the log, cursors and resets included', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const log = QuadStore.memoryLog();
      const { memory: first } = yield* openReplica(log);
      yield* first.put([said('f1', 'dima', 'indexer')]);
      yield* first.reset();
      yield* first.put([said('f2', 'rich', 'ui'), said('f3', 'kai', 'ui')], { read: { source: CHAT, through: 'f3' } });

      const { memory: rebuilt } = yield* openReplica(log);
      expect(yield* rebuilt.query(MemoryQuery.facts())).toHaveLength(2);
      expect(yield* rebuilt.query(MemoryQuery.cursor(CHAT))).toBe('f3');
      expect(ids(yield* rebuilt.query(MemoryQuery.facts()))).toEqual(ids(yield* first.query(MemoryQuery.facts())));
    }).pipe(Effect.scoped),
  );

  it.effect('facts imported with the state of the run that found them wake subscriptions', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const { memory, context } = yield* openReplica();
      yield* memory.subscribe({
        id: WATCH,
        rules: 'wake(dima) :- speaker(F, dima).',
        createdAt: new Date(START).toISOString(),
      });
      const state: Pipeline.State = { name: 'crawl', status: 'done', sources: [], stages: [] };
      const quads = [...Mapping.factToTriples(said('f1', 'dima', 'indexer')), ...Pipeline.toQuads(state)];
      yield* Context.get(context, RdfStore.RdfStore).import(new TextEncoder().encode(Trig.write(quads)), 'trig');
      yield* settle;
      expect(yield* memory.query(MemoryQuery.facts())).toHaveLength(1);
      expect(yield* memory.take(WATCH)).toHaveLength(1);
    }).pipe(Effect.scoped),
  );

  it.effect('a replica follows what another writes and wakes its own subscriptions', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const log = QuadStore.memoryLog();
      const { memory: writer } = yield* openReplica(log);
      const { memory: reader } = yield* openReplica(log);
      yield* reader.subscribe({
        id: WATCH,
        rules: 'wake(dima) :- speaker(F, dima).',
        createdAt: new Date(START).toISOString(),
      });

      yield* writer.put([said('f1', 'dima', 'indexer')]);
      yield* settle;
      expect(yield* reader.query(MemoryQuery.facts())).toHaveLength(1);
      expect(yield* reader.take(WATCH)).toHaveLength(1);
      // Subscriptions and outboxes are the device's own: the writer has none.
      expect(yield* writer.subscriptions()).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect('a cursor moves with its facts, replacing the one before', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const { memory } = yield* openReplica();
      yield* memory.put([said('f1', 'dima', 'indexer')], { read: { source: CHAT, through: 'f1' } });
      yield* memory.put([said('f2', 'dima', 'ui')], { read: { source: CHAT, through: 'f2' } });
      expect(yield* memory.query(MemoryQuery.cursor(CHAT))).toBe('f2');
    }).pipe(Effect.scoped),
  );

  it.effect('a store exports its memory and another imports it, in both formats', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const source = yield* openReplica();
      yield* source.memory.put([said('f1', 'dima', 'indexer'), said('f2', 'rich', 'ui')]);
      const facts = ids(yield* source.memory.query(MemoryQuery.facts()));
      const store = Context.get(source.context, RdfStore.RdfStore);
      for (const format of ['trig', 'binary'] as const) {
        const data = yield* store.export(format);
        const target = yield* openReplica();
        yield* Context.get(target.context, RdfStore.RdfStore).import(data, format);
        expect(ids(yield* target.memory.query(MemoryQuery.facts()))).toEqual(facts);
      }
    }).pipe(Effect.scoped),
  );

  it.effect('SPARQL that is not a SELECT is refused for rows', () =>
    Effect.gen(function* () {
      const { memory } = yield* openReplica();
      const error = yield* Effect.flip(memory.query(MemoryQuery.sparql('ASK { ?s ?p ?o }')));
      expect(error.cause).toBeInstanceOf(Error);
      expect(error.cause instanceof Error && error.cause.message).toMatch(/SELECT/);
      expect(yield* memory.query(MemoryQuery.sparql('PREFIX x: <urn:x:> SELECT ?s WHERE { ?s x:p ?o }'))).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect('facts are read back by the conversation they came from', () =>
    Effect.gen(function* () {
      const { memory } = yield* openReplica();
      yield* memory.put([...read(M1, 'indexer'), ...read(M2, 'mailer', MAIL)]);
      const facts = yield* memory.query(MemoryQuery.facts({ conversation: CHAT }));
      expect(objects(facts)).toEqual(['indexer']);
      expect(facts[0].attribution.conversation).toBe(CHAT);
    }).pipe(Effect.scoped),
  );

  it.effect('a put replaces what its sources said before and leaves the others', () =>
    Effect.gen(function* () {
      const { memory } = yield* openReplica();
      yield* memory.put([...read(M1, 'indexer'), ...read(M2, 'ui')], {
        read: [
          { source: M1, through: 'h1' },
          { source: M2, through: 'h2' },
        ],
      });
      yield* memory.put(read(M1, 'parser'), { replaces: [M1], read: [{ source: M1, through: 'h3' }] });
      expect(objects(yield* memory.query(MemoryQuery.facts()))).toEqual(['parser', 'ui']);
      expect(yield* memory.query(MemoryQuery.cursor(M1))).toBe('h3');
      expect(yield* memory.query(MemoryQuery.cursor(M2))).toBe('h2');
    }).pipe(Effect.scoped),
  );

  it.effect('a forgotten source leaves no fact, cursor or quote behind', () =>
    Effect.gen(function* () {
      const { memory } = yield* openReplica();
      yield* memory.put(read(M1, 'indexer', CHAT, 'tinkers with'), { read: { source: M1, through: 'h1' } });
      const quoted = `SELECT ?s WHERE { { ?s ?p "I work on indexer" } UNION { GRAPH ?g { ?s ?p "I work on indexer" } } }`;
      expect((yield* memory.query(MemoryQuery.sparql(quoted))).length).toBeGreaterThan(1);
      yield* memory.put([], { replaces: [M1] });
      expect(yield* memory.query(MemoryQuery.facts())).toEqual([]);
      expect(yield* memory.query(MemoryQuery.cursor(M1))).toBeUndefined();
      expect(yield* memory.query(MemoryQuery.sparql(quoted))).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect('a replaced fact takes its waiting event with it on every replica, and new facts still wake', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const log = QuadStore.memoryLog();
      const { memory: writer } = yield* openReplica(log);
      const { memory: reader } = yield* openReplica(log);
      for (const memory of [writer, reader]) {
        yield* memory.subscribe({
          id: WATCH,
          rules: 'wake(dima) :- speaker(F, dima).',
          createdAt: new Date(START).toISOString(),
        });
      }
      yield* writer.put(read(M1, 'indexer'));
      yield* settle;
      expect(yield* reader.take(WATCH)).toHaveLength(1);

      yield* writer.put([], { replaces: [M1] });
      yield* settle;
      for (const memory of [writer, reader]) {
        expect(yield* memory.query(MemoryQuery.facts())).toEqual([]);
        expect(yield* memory.take(WATCH)).toEqual([]);
      }

      yield* writer.put(read(M2, 'ui'), { replaces: [M1] });
      yield* settle;
      for (const memory of [writer, reader]) {
        expect(objects(yield* memory.query(MemoryQuery.facts()))).toEqual(['ui']);
        expect(yield* memory.take(WATCH)).toHaveLength(1);
      }
    }).pipe(Effect.scoped),
  );

  it.effect('a fact that arrives right behind a deletion still wakes', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const log = QuadStore.memoryLog();
      const { memory: writer } = yield* openReplica(log);
      yield* writer.put(read(M1, 'indexer'));
      const store = yield* openStore(log);
      // Held back until both are stored, as when a device catches up.
      const held: (() => void)[] = [];
      const reader = yield* RdfMemory.make({
        ...store,
        listen: (onApplied) => store.listen((batch) => held.push(() => onApplied(batch))),
      });
      yield* reader.subscribe({
        id: WATCH,
        rules: 'achieved(goal) :- fact(_, _, _, ui).',
        createdAt: new Date(START).toISOString(),
      });
      yield* writer.put([], { replaces: [M1] });
      yield* writer.put(read(M2, 'ui'));
      yield* settle;
      held.forEach((deliver) => deliver());
      yield* settle;
      expect(yield* reader.take(WATCH)).toHaveLength(1);
    }).pipe(Effect.scoped),
  );

  it.effect('a deletion whose cleanup failed hands out none of the deleted facts', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(START);
      const store = yield* openStore();
      let failing = false;
      const memory = yield* RdfMemory.make({
        ...store,
        write: (writes, options) =>
          failing && options?.local
            ? Effect.fail(new RdfStore.RdfStoreError({ message: 'disk full' }))
            : store.write(writes, options),
      });
      yield* memory.subscribe({
        id: WATCH,
        rules: 'wake(dima) :- speaker(F, dima).',
        createdAt: new Date(START).toISOString(),
      });
      yield* memory.put(read(M1, 'indexer'));
      failing = true;
      const exit = yield* Effect.exit(memory.put([], { replaces: [M1] }));
      expect(exit._tag).toBe('Failure');
      failing = false;
      const events = yield* memory.take(WATCH);
      expect(events.flatMap(({ facts }) => objects(facts))).toEqual([]);
    }).pipe(Effect.scoped),
  );
});
