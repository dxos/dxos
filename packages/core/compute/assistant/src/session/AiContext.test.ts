//
// Copyright 2025 DXOS.org
//

import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test, vi } from 'vitest';

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, DXN, Feed, Filter, Obj, Query, Ref, Type } from '@dxos/echo';
import { TestDatabaseLayer, closeFeedWrites } from '@dxos/echo-client/testing';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { EID } from '@dxos/keys';
import { Text } from '@dxos/schema';

import * as AiContext from './AiContext.ts';

const TypeA = Type.makeObject(DXN.make('org.dxos.type.a', '0.1.0'))(Schema.Struct({}));
const TypeB = Type.makeObject(DXN.make('org.dxos.type.b', '0.1.0'))(Schema.Struct({}));

/** The binding changes a binder wrote to `feed`. */
const bindingEvents = (feed: Feed.Feed) =>
  Effect.map(Feed.query(feed, Query.type(Trajectory.Event)).run, (events) =>
    events.filter((event) => event.payload._tag === 'contextBind' || event.payload._tag === 'contextUnbind'),
  );

describe('AiContext.Binder', () => {
  const TestLayer = TestDatabaseLayer({ types: [Feed.Feed, TypeA, TypeB, Skill.Skill, Text.Text, Trajectory.Event] });

  // A skill the user authored in a space has no registry key; it used to be dropped on the way in,
  // which made the picker's toggle a silent no-op (DX-1248).
  test.for([
    ['keyed', () => Skill.make({ key: 'org.dxos.skill.local', name: 'Local' })],
    ['keyless', () => Obj.make(Skill.Skill, { name: 'Local', instructions: Template.make(), tools: [] })],
  ] as const)('binds a %s skill stored in the space DB', async ([, makeSkill], { expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();

      const skill = yield* Database.add(makeSkill());

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.bind({ skills: [Ref.make(skill)] }));
      const afterBind = binder.getSkills();
      yield* Effect.promise(() => binder.sync());
      const afterSync = binder.getSkills();
      yield* Effect.promise(() => binder.close());

      const reader = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => reader.open());
      const afterReopen = reader.getSkills();
      yield* Effect.promise(() => reader.close());

      expect(afterBind.map((bound) => Obj.getURI(bound))).toEqual([Obj.getURI(skill)]);
      expect(afterSync.map((bound) => Obj.getURI(bound))).toEqual([Obj.getURI(skill)]);
      expect(afterReopen.map((bound) => Obj.getURI(bound))).toEqual([Obj.getURI(skill)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('reopened binder resolves all distinct bound objects', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();

      const a = yield* Database.add(Obj.make(TypeA, {}));
      const b = yield* Database.add(Obj.make(TypeB, {}));

      // Bind two distinct objects across two separate bindings (as the chat + companion do).
      const writer = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => writer.open());
      yield* Effect.promise(() => writer.bind({ objects: [Ref.make(a)] }));
      yield* Effect.promise(() => writer.bind({ objects: [Ref.make(b)] }));
      yield* Effect.promise(() => writer.close());

      // Reopen over the same feed (the path ContextModule takes): bindings are re-read via _reduce.
      const reader = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => reader.open());
      const objects = reader.getObjects();
      yield* Effect.promise(() => reader.close());

      expect(objects.map((obj) => Obj.getURI(obj)).sort()).toEqual([Obj.getURI(a), Obj.getURI(b)].sort());
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a binding made while the binder opens follows the ones it reads', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const first = yield* Database.add(Obj.make(TypeA, {}));
      const second = yield* Database.add(Obj.make(TypeB, {}));

      const writer = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => writer.open());
      yield* Effect.promise(() => writer.bind({ objects: [Ref.make(first)] }));
      yield* Effect.promise(() => writer.close());

      const binder = new AiContext.Binder({ feed, runtime });
      const opening = binder.open();
      // `open` starts reading a microtask later.
      yield* Effect.promise(() => Promise.resolve());
      yield* Effect.promise(() => binder.bind({ objects: [Ref.make(first), Ref.make(second)] }));
      yield* Effect.promise(() => opening);
      expect(binder.getObjects().map((object) => object.id)).toEqual([first.id, second.id]);
      yield* Effect.promise(() => binder.close());

      // What the feed already bound is not written again.
      const events = yield* bindingEvents(feed);
      expect(
        events.map(({ payload }) => (payload._tag === 'contextBind' ? payload.objects?.length : undefined)),
      ).toEqual([1, 1]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a binding made while the first read of the feed fails is still written', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const object = yield* Database.add(Obj.make(TypeA, {}));

      // The binder's query is private; any query result shares its prototype, which is where `run` lives.
      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(Trajectory.Event))),
      );
      const run = vi
        .spyOn(Object.getPrototypeOf(probe), 'run')
        .mockRejectedValueOnce(new Error('Timeout [30,000ms]: index query'));
      const binder = new AiContext.Binder({ feed, runtime });
      const opening = binder.open().then(
        () => true,
        () => false,
      );
      // `open` starts reading a microtask later.
      yield* Effect.promise(() => Promise.resolve());
      yield* Effect.promise(() => binder.bind({ objects: [Ref.make(object)] }));
      const opened = yield* Effect.promise(() => opening);
      run.mockRestore();

      expect(opened).toBe(false);
      expect(binder.getObjects().map(({ id }) => id)).toEqual([object.id]);
      expect(yield* bindingEvents(feed)).toHaveLength(1);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('whenWritten waits for the edits asked for while the binder opens', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const object = yield* Database.add(Obj.make(TypeA, {}));
      const ref = Ref.make(object);

      const binder = new AiContext.Binder({ feed, runtime });
      const opening = binder.open();
      // `open` starts reading a microtask later.
      yield* Effect.promise(() => Promise.resolve());
      const edits = [
        binder.bind({ objects: [ref] }),
        binder.setConnection(ref, false),
        binder.unbind({ objects: [ref] }),
      ];
      yield* Effect.promise(() => binder.whenWritten());
      expect(yield* bindingEvents(feed)).toHaveLength(3);

      yield* Effect.promise(() => Promise.all([opening, ...edits]));
      yield* Effect.promise(() => binder.close());
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a holding binder writes its bindings only when flushed', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = Feed.make();
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));
      const b = yield* Database.add(Obj.make(TypeB, {}));

      const binder = new AiContext.Binder({ feed, runtime, hold: true });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.bind({ objects: [Ref.make(a), Ref.make(b)] }));
      yield* Effect.promise(() => binder.unbind({ objects: [Ref.make(b)] }));
      const held = binder.getObjects();

      yield* Database.add(feed);
      const beforeFlush = yield* bindingEvents(feed);
      yield* Effect.promise(() => binder.flush());
      yield* Effect.promise(() => binder.close());

      const reader = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => reader.open());
      const reopened = reader.getObjects();
      yield* Effect.promise(() => reader.close());

      expect(held.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(a)]);
      expect(beforeFlush).toHaveLength(0);
      expect(reopened.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(a)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a connection is on until the conversation turns it off, and the latest change survives a reopen', async ({
    expect,
  }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const [a, b, c] = yield* Effect.forEach([0, 1, 2], () => Database.add(Obj.make(TypeA, {})));

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.setConnection(Ref.make(a), false));
      yield* Effect.promise(() => binder.setConnection(Ref.make(b), false));
      yield* Effect.promise(() => binder.setConnection(Ref.make(b), true));
      yield* Effect.promise(() => binder.close());

      const reader = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => reader.open());
      const states = reader.getConnections();
      yield* Effect.promise(() => reader.close());

      expect([a, b, c].map((connection) => AiContext.isConnectionOn(states, connection))).toEqual([false, true, true]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a built-in connection is off until turned on, and is bound by its key in every process', async ({ expect }) => {
    // Each process makes its own copy of a built-in from code: same key, different object.
    const builtin = () => Obj.make(TypeA, { [Obj.Meta]: { key: 'org.dxos.mcp.test' } });
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const here = builtin();

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      const before = AiContext.isConnectionOn(binder.getConnections(), here);
      yield* Effect.promise(() => binder.setConnection(AiContext.connectionRef(here), true));
      yield* Effect.promise(() => binder.close());

      const states = yield* AiContext.boundConnections(feed);
      expect(before).toBe(false);
      expect(AiContext.isConnectionOn(states, builtin())).toBe(true);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a holding binder writes its connection changes when flushed', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = Feed.make();
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));

      const binder = new AiContext.Binder({ feed, runtime, hold: true });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.setConnection(Ref.make(a), false));
      const held = AiContext.isConnectionOn(binder.getConnections(), a);
      yield* Database.add(feed);
      yield* Effect.promise(() => binder.flush());
      yield* Effect.promise(() => binder.close());

      const states = yield* AiContext.boundConnections(feed);
      expect(held).toBe(false);
      expect(AiContext.isConnectionOn(states, a)).toBe(false);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a holding binder resolves a registry skill bound by URI', async ({ expect }) => {
    const registered = Skill.make({ key: 'org.dxos.skill.registered', name: 'Registered' });
    await Effect.gen(function* () {
      const runtime = yield* Effect.context<Database.Service>();

      const binder = new AiContext.Binder({ feed: Feed.make(), runtime, hold: true });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() =>
        binder.bind({ skills: [Ref.fromURI(Skill.registryURI('org.dxos.skill.registered'))] }),
      );
      const skills = binder.getSkills();
      yield* Effect.promise(() => binder.close());

      expect(skills.map((skill) => Skill.getKey(skill))).toEqual(['org.dxos.skill.registered']);
    })
      .pipe(
        Effect.provide(
          TestDatabaseLayer({
            types: [Feed.Feed, TypeA, TypeB, Skill.Skill, Text.Text, Trajectory.Event],
            registry: [registered],
          }),
        ),
      )
      .pipe(Effect.runPromise);
  });

  test('a default skill is on without being written, until the conversation turns it off', async ({ expect }) => {
    const key = 'org.dxos.skill.registered';
    const ref = Ref.fromURI(Skill.registryURI(key));
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const other = yield* Database.add(Skill.make({ key: 'org.dxos.skill.local', name: 'Local' }));
      const fork = yield* Database.add(Skill.make({ key, name: 'Fork' }));

      const useBinder = <T>(fn: (binder: AiContext.Binder) => T | Promise<T>) =>
        Effect.promise(async () => {
          const binder = new AiContext.Binder({ feed, runtime, defaultSkills: [ref] });
          await binder.open();
          try {
            return await fn(binder);
          } finally {
            await binder.close();
          }
        });
      const names = (binder: AiContext.Binder) =>
        binder
          .getSkills()
          .map(({ name }) => name)
          .sort();

      expect(yield* useBinder(names)).toEqual(['Registered']);
      expect(yield* bindingEvents(feed)).toHaveLength(0);

      yield* useBinder((binder) => binder.bind({ skills: [Ref.make(other)] }));
      expect(yield* useBinder(names)).toEqual(['Local', 'Registered']);

      // The conversation's own copy stands in for the default, so its tools are not doubled.
      yield* useBinder((binder) => binder.bind({ skills: [Ref.make(fork)] }));
      expect(yield* useBinder(names)).toEqual(['Fork', 'Local']);
      yield* useBinder((binder) => binder.unbind({ skills: [Ref.make(fork)] }));

      yield* useBinder((binder) => binder.unbind({ skills: [ref] }));
      expect(yield* useBinder(names)).toEqual(['Local']);

      yield* useBinder((binder) => binder.bind({ skills: [ref] }));
      expect(yield* useBinder(names)).toEqual(['Local', 'Registered']);
    })
      .pipe(
        Effect.provide(
          TestDatabaseLayer({
            types: [Feed.Feed, TypeA, TypeB, Skill.Skill, Text.Text, Trajectory.Event],
            registry: [Skill.make({ key, name: 'Registered' })],
          }),
        ),
      )
      .pipe(Effect.runPromise);
  });

  // Run between agent turns: a rejected re-read used to fail the whole agent process.
  test('a sync whose query fails keeps the current bindings', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.bind({ objects: [Ref.make(a)] }));

      // The binder's query is private; any query result shares its prototype, which is where `run` lives.
      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(Trajectory.Event))),
      );
      const run = vi
        .spyOn(Object.getPrototypeOf(probe), 'run')
        .mockRejectedValueOnce(new Error('Timeout [20,000ms]: index query'));
      yield* Effect.promise(() => binder.sync());
      const failedReads = run.mock.calls.length;
      run.mockRestore();
      const objects = binder.getObjects();
      yield* Effect.promise(() => binder.close());

      expect(failedReads).toBe(1);
      expect(objects.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(a)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('sync re-reads only after a binding is written in this realm, and then sees it', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));

      const agent = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => agent.open());

      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(Trajectory.Event))),
      );
      const run = vi.spyOn(Object.getPrototypeOf(probe), 'run');
      yield* Effect.promise(() => agent.sync());
      const idleReads = run.mock.calls.length;

      // Another binder over the same feed stands in for a tool binding into the agent's chat.
      const tool = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => tool.open());
      yield* Effect.promise(() => tool.bind({ objects: [Ref.make(a)] }));
      yield* Effect.promise(() => tool.close());
      run.mockClear();
      yield* Effect.promise(() => agent.sync());
      const writeReads = run.mock.calls.length;
      run.mockRestore();
      const objects = agent.getObjects();
      yield* Effect.promise(() => agent.close());

      expect(idleReads).toBe(0);
      expect(writeReads).toBe(1);
      expect(objects.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(a)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('sync re-reads a binding written outside this realm once the host notes it', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));

      const agent = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => agent.open());

      // Appended straight to the feed, as a tool running in another worker does: this realm counts no write.
      yield* Feed.append(feed, [
        Obj.make(AiContext.Binding, {
          skills: { added: [], removed: [] },
          objects: { added: [Ref.make(a)], removed: [] },
        }),
      ]);
      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(AiContext.Binding))),
      );
      const run = vi.spyOn(Object.getPrototypeOf(probe), 'run');
      yield* Effect.promise(() => agent.sync());
      const unnotedReads = run.mock.calls.length;

      AiContext.noteExternalBindingWrite();
      yield* Effect.promise(() => agent.sync());
      const notedReads = run.mock.calls.length - unnotedReads;
      run.mockRestore();
      const objects = agent.getObjects();
      yield* Effect.promise(() => agent.close());

      expect(unnotedReads).toBe(0);
      expect(notedReads).toBe(1);
      expect(objects.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(a)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('sync after a noted external write waits for the index to return it', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));

      const agent = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => agent.open());

      yield* Feed.append(feed, [
        Obj.make(AiContext.Binding, {
          skills: { added: [], removed: [] },
          objects: { added: [Ref.make(a)], removed: [] },
        }),
      ]);
      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(AiContext.Binding))),
      );
      // The first read returns the feed as an index that has not yet seen the append would.
      const run = vi.spyOn(Object.getPrototypeOf(probe), 'run').mockResolvedValueOnce([]);
      AiContext.noteExternalBindingWrite();
      yield* Effect.promise(() => agent.sync());
      const reads = run.mock.calls.length;
      run.mockRestore();
      const objects = agent.getObjects();
      yield* Effect.promise(() => agent.close());

      expect(reads).toBe(2);
      expect(objects.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(a)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a local binding read first does not end the wait for a noted external one', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const local = yield* Database.add(Obj.make(TypeA, {}));
      const external = yield* Database.add(Obj.make(TypeA, {}));

      const agent = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => agent.open());
      yield* Effect.promise(() => agent.bind({ objects: [Ref.make(local)] }));
      yield* Feed.append(feed, [
        Obj.make(AiContext.Binding, {
          skills: { added: [], removed: [] },
          objects: { added: [Ref.make(external)], removed: [] },
        }),
      ]);
      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(AiContext.Binding))),
      );
      const [localBinding] = yield* Effect.promise(() => probe.run());
      // The first read holds the local binding but not yet the external one.
      const run = vi.spyOn(Object.getPrototypeOf(probe), 'run').mockResolvedValueOnce([localBinding]);
      AiContext.noteExternalBindingWrite();
      yield* Effect.promise(() => agent.sync());
      const reads = run.mock.calls.length;
      run.mockRestore();
      const objects = agent.getObjects();
      yield* Effect.promise(() => agent.close());

      // The stale first read is retried; how many more reads the index needs is not this test's concern.
      expect(reads).toBeGreaterThanOrEqual(2);
      expect(objects.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(local), Obj.getURI(external)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a local write the index has not returned yet still counts toward the next external wait', async ({
    expect,
  }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const local = yield* Database.add(Obj.make(TypeA, {}));
      const external = yield* Database.add(Obj.make(TypeA, {}));

      const agent = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => agent.open());
      yield* Effect.promise(() => agent.bind({ objects: [Ref.make(local)] }));
      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(AiContext.Binding))),
      );
      const [localBinding] = yield* Effect.promise(() => probe.run());
      // A local-only sync whose read does not yet hold the local write.
      const run = vi.spyOn(Object.getPrototypeOf(probe), 'run').mockResolvedValueOnce([]);
      yield* Effect.promise(() => agent.sync());

      yield* Feed.append(feed, [
        Obj.make(AiContext.Binding, {
          skills: { added: [], removed: [] },
          objects: { added: [Ref.make(external)], removed: [] },
        }),
      ]);
      // The next read holds the late local write but not yet the external one.
      run.mockResolvedValueOnce([localBinding]);
      const before = run.mock.calls.length;
      AiContext.noteExternalBindingWrite();
      yield* Effect.promise(() => agent.sync());
      const reads = run.mock.calls.length - before;
      run.mockRestore();
      const objects = agent.getObjects();
      yield* Effect.promise(() => agent.close());

      expect(reads).toBeGreaterThanOrEqual(2);
      expect(objects.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(local), Obj.getURI(external)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a failed retry leaves the noted write for the next sync', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));

      const agent = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => agent.open());
      yield* Feed.append(feed, [
        Obj.make(AiContext.Binding, {
          skills: { added: [], removed: [] },
          objects: { added: [Ref.make(a)], removed: [] },
        }),
      ]);
      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(AiContext.Binding))),
      );
      const run = vi
        .spyOn(Object.getPrototypeOf(probe), 'run')
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new Error('index query timed out'));
      AiContext.noteExternalBindingWrite();
      yield* Effect.promise(() => agent.sync());
      const failedSyncReads = run.mock.calls.length;
      yield* Effect.promise(() => agent.sync());
      const nextSyncReads = run.mock.calls.length - failedSyncReads;
      run.mockRestore();
      const objects = agent.getObjects();
      yield* Effect.promise(() => agent.close());

      expect(failedSyncReads).toBe(2);
      expect(nextSyncReads).toBe(1);
      expect(objects.map((obj) => Obj.getURI(obj))).toEqual([Obj.getURI(a)]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  // `bindChatContext` re-binds on every companion open; a ref whose target does not resolve here (a
  // registry skill bound by URI) used to read as new each time and append a duplicate binding.
  test('re-binding an unchanged ref appends nothing', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const a = yield* Database.add(Obj.make(TypeA, {}));
      const skill: Ref.Ref<Skill.Skill> = Ref.fromURI(Skill.registryURI('org.dxos.skill.unresolved'));
      const props = () => ({ skills: [skill], objects: [Ref.make(a)] });

      for (let round = 0; round < 3; round++) {
        const binder = new AiContext.Binder({ feed, runtime });
        yield* Effect.promise(() => binder.use((binder: AiContext.Binder) => binder.bind(props())));
      }

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.bind(props()));
      yield* Effect.promise(() => binder.bind(props()));
      yield* Effect.promise(() => binder.close());

      const bindings = yield* bindingEvents(feed);
      expect(bindings).toHaveLength(1);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('re-binding after an unbind appends again', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const skill: Ref.Ref<Skill.Skill> = Ref.fromURI(Skill.registryURI('org.dxos.skill.unresolved'));

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.bind({ skills: [skill] }));
      yield* Effect.promise(() => binder.unbind({ skills: [skill] }));
      yield* Effect.promise(() => binder.bind({ skills: [skill] }));
      yield* Effect.promise(() => binder.close());

      const bindings = yield* bindingEvents(feed);
      expect(bindings).toHaveLength(3);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('should handle bind with Ref', async () => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();

      const TestSchema = Type.makeObject(DXN.make('org.dxos.type.example', '0.1.0'))(Schema.Struct({}));

      const obj = Obj.make(TestSchema, {});
      const ref = Ref.make(obj);

      const binder = new AiContext.Binder({ feed, runtime });

      yield* Effect.promise(() =>
        binder.bind({
          skills: [],
          objects: [ref],
        }),
      );
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a skill unbound by another form of its URI stays unbound', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const skill = yield* Database.add(Skill.make({ key: 'org.dxos.skill.local', name: 'Local' }));
      const local: Ref.Ref<Skill.Skill> = Ref.fromURI(EID.make({ entityId: skill.id }));
      const absolute: Ref.Ref<Skill.Skill> = Ref.fromURI(Obj.getURI(skill, { prefer: 'absolute' }));
      expect(local.uri).not.toBe(absolute.uri);

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.bind({ skills: [absolute] }));
      yield* Effect.promise(() => binder.unbind({ skills: [local] }));
      yield* Effect.promise(() => binder.sync());
      const synced = binder.getSkills();
      yield* Effect.promise(() => binder.close());

      expect(synced).toEqual([]);
      expect([...(yield* AiContext.readBindings(feed)).skills]).toEqual([]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a binding made in a branch reaches an open binder, and main can remove it', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const object = yield* Database.add(Obj.make(TypeA, {}));
      const sender: Trajectory.Sender = { role: 'assistant' };
      yield* Feed.append(feed, [Trajectory.make({ payload: { _tag: 'message', blocks: [] }, sender })]);
      const [root] = yield* Feed.walk(feed, Filter.type(Trajectory.Event)).run;

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      const branch = yield* Feed.fork(feed, [Trajectory.make({ payload: { _tag: 'turnBegin' }, sender })], {
        at: root,
      });
      yield* Feed.append(
        feed,
        [Trajectory.make({ payload: { _tag: 'contextBind', skills: [], objects: [Ref.make(object)] }, sender })],
        { branch },
      );
      yield* Effect.promise(() =>
        vi.waitFor(() => expect(binder.getObjects().map(({ id }) => id)).toEqual([object.id])),
      );

      yield* Effect.promise(() => binder.unbind({ objects: [Ref.make(object)] }));
      yield* Effect.promise(() => binder.sync());
      const removed = binder.getObjects();
      yield* Effect.promise(() => binder.close());
      expect(removed).toEqual([]);
      expect([...(yield* AiContext.readBindings(feed)).objects]).toEqual([]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a bound object that arrives after its binding appears once it does', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const { db } = yield* Database.Service;
      const runtime = yield* Effect.context<Database.Service>();
      const late = Obj.make(TypeA, {});

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() =>
        binder.bind({ objects: [Ref.fromURI(EID.make({ spaceId: db.spaceId, entityId: late.id }))] }),
      );
      yield* Effect.promise(() => binder.sync());
      expect(binder.getObjects()).toEqual([]);

      yield* Database.add(late);
      yield* Effect.promise(() => vi.waitFor(() => expect(binder.getObjects().map(({ id }) => id)).toEqual([late.id])));
      yield* Effect.promise(() => binder.close());
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a late reference does not bring back an object unbound while it loaded', async ({ expect }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const { db } = yield* Database.Service;
      const runtime = yield* Effect.context<Database.Service>();
      const kept = yield* Database.add(Obj.make(TypeA, {}));
      const late = Obj.make(TypeA, {});
      const lateRef: Ref.Ref<Obj.Unknown> = Ref.fromURI(EID.make({ spaceId: db.spaceId, entityId: late.id }));

      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.open());
      yield* Effect.promise(() => binder.bind({ objects: [Ref.make(kept), lateRef] }));
      const syncing = binder.sync();
      yield* Effect.promise(() => binder.unbind({ objects: [lateRef, Ref.make(kept)] }));
      yield* Database.add(late);
      yield* Effect.promise(() => syncing);
      yield* Effect.promise(() => binder.sync());
      const objects = binder.getObjects();
      yield* Effect.promise(() => binder.close());
      expect(objects).toEqual([]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a binder whose first read failed does not claim to know the saved connections until it opens', async ({
    expect,
  }) => {
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const runtime = yield* Effect.context<Database.Service>();
      const connection = yield* Database.add(Obj.make(TypeA, {}));
      const writer = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => writer.open());
      yield* Effect.promise(() => writer.setConnection(Ref.make(connection), false));
      yield* Effect.promise(() => writer.close());

      const probe = yield* Effect.promise(() =>
        RuntimeProvider.runPromise(Effect.succeed(runtime))(Feed.query(feed, Query.type(Trajectory.Event))),
      );
      const run = vi
        .spyOn(Object.getPrototypeOf(probe), 'run')
        .mockRejectedValueOnce(new Error('Timeout [30,000ms]: index query'));
      const binder = new AiContext.Binder({ feed, runtime });
      const opened = yield* Effect.promise(() =>
        binder.open().then(
          () => true,
          () => false,
        ),
      );
      run.mockRestore();
      expect(opened).toBe(false);
      expect(binder.isKnown()).toBe(false);

      yield* Effect.promise(() => binder.open());
      expect(binder.isKnown()).toBe(true);
      expect(AiContext.isConnectionOn(binder.getConnections(), connection)).toBe(false);
      yield* Effect.promise(() => binder.close());
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  test('a holding binder that closes while a late target resolves stays empty', async ({ expect }) => {
    await Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const runtime = yield* Effect.context<Database.Service>();
      const [arriving, missing] = [Obj.make(TypeA, {}), Obj.make(TypeA, {})];
      const objects = [arriving, missing].map(({ id }): Ref.Ref<Obj.Unknown> =>
        Ref.fromURI(EID.make({ spaceId: db.spaceId, entityId: id })),
      );
      const binder = new AiContext.Binder({ feed: Feed.make(), runtime, hold: true });
      yield* Effect.promise(() => binder.open());
      const resolving = binder.bind({ objects });
      yield* Database.add(arriving);
      yield* Effect.promise(() => binder.close());
      yield* Effect.promise(() => resolving);
      expect(binder.getObjects()).toEqual([]);

      // A listener left behind would resolve again, and show what a closed binder no longer has.
      yield* Database.add(missing);
      yield* Effect.promise(() => db.flush());
      yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(binder.getObjects()).toEqual([]);
    })
      .pipe(Effect.provide(TestLayer))
      .pipe(Effect.runPromise);
  });

  describe('when the feed store refuses a change', () => {
    test('a refresh while the change is under way does not keep it, and a retry writes it', async ({ expect }) => {
      await Effect.gen(function* () {
        const { db } = yield* Database.Service;
        const feed = yield* Database.add(Feed.make());
        const runtime = yield* Effect.context<Database.Service>();
        const [connection, kept] = yield* Effect.forEach([0, 1], () => Database.add(Obj.make(TypeA, {})));
        const [binder, other] = [0, 1].map(() => new AiContext.Binder({ feed, runtime }));
        yield* Effect.promise(() => Promise.all([binder.open(), other.open()]));
        const shown = () => ({
          on: AiContext.isConnectionOn(binder.getConnections(), connection),
          objects: binder.getObjects().map(({ id }) => id),
        });
        yield* Effect.promise(() => other.bind({ objects: [Ref.make(kept)] }));

        const answer = yield* Deferred.make<void>();
        const connect = yield* closeFeedWrites(db, { until: Deferred.await(answer) });
        const edit = Promise.allSettled([binder.setConnection(Ref.make(connection), false)]);
        yield* Effect.promise(() => binder.sync());
        expect(shown()).toEqual({ on: false, objects: [kept.id] });
        yield* Deferred.succeed(answer, undefined);
        const [{ status }] = yield* Effect.promise(() => edit);
        expect(status).toBe('rejected');
        expect(shown()).toEqual({ on: true, objects: [kept.id] });

        yield* connect;
        yield* Effect.promise(() => binder.setConnection(Ref.make(connection), false));
        expect(shown()).toEqual({ on: false, objects: [kept.id] });
        expect(AiContext.isConnectionOn(yield* AiContext.boundConnections(feed), connection)).toBe(false);
        yield* Effect.promise(() => Promise.all([binder.close(), other.close()]));
      })
        .pipe(Effect.scoped, Effect.provide(TestLayer))
        .pipe(Effect.runPromise);
    });

    test('a change made while a failed one is undone is kept', async ({ expect }) => {
      await Effect.gen(function* () {
        const { db } = yield* Database.Service;
        const feed = yield* Database.add(Feed.make());
        const runtime = yield* Effect.context<Database.Service>();
        const [refused, wanted] = yield* Effect.forEach([0, 1], () => Database.add(Obj.make(TypeA, {})));
        const binder = new AiContext.Binder({ feed, runtime });
        yield* Effect.promise(() => binder.open());
        const shown = () =>
          [refused, wanted].map((connection) => AiContext.isConnectionOn(binder.getConnections(), connection));

        const connect = yield* closeFeedWrites(db);
        const failing = binder.setConnection(Ref.make(refused), false);
        const next = Promise.withResolvers<void>();
        const unsubscribe = binder.subscribeConnections(() => {
          unsubscribe();
          Effect.runSync(connect);
          next.resolve(binder.setConnection(Ref.make(wanted), false));
        });
        yield* Effect.promise(() => expect(failing).rejects.toThrow(AiContext.BindingNotSavedError));
        yield* Effect.promise(() => next.promise);
        expect(shown()).toEqual([true, false]);
        const saved = yield* AiContext.boundConnections(feed);
        expect([refused, wanted].map((connection) => AiContext.isConnectionOn(saved, connection))).toEqual([
          true,
          false,
        ]);
        yield* Effect.promise(() => binder.close());
      })
        .pipe(Effect.scoped, Effect.provide(TestLayer))
        .pipe(Effect.runPromise);
    });

    test('a connection keeps the state it had, and the same change can be made again', async ({ expect }) => {
      await Effect.gen(function* () {
        const { db } = yield* Database.Service;
        const feed = yield* Database.add(Feed.make());
        const runtime = yield* Effect.context<Database.Service>();
        const [saved, refused] = yield* Effect.forEach([0, 1], () => Database.add(Obj.make(TypeA, {})));
        const binder = new AiContext.Binder({ feed, runtime });
        yield* Effect.promise(() => binder.open());
        yield* Effect.promise(() => binder.setConnection(Ref.make(saved), false));
        const shown = () =>
          [saved, refused].map((connection) => AiContext.isConnectionOn(binder.getConnections(), connection));
        const reported: boolean[][] = [];
        binder.subscribeFailures(() => reported.push(shown()));

        const connect = yield* closeFeedWrites(db);
        const edit = binder.setConnection(Ref.make(refused), false);
        const during = shown();
        const written = binder.whenWritten();
        const outcomes = yield* Effect.promise(() => Promise.allSettled([edit, written]));
        expect(during).toEqual([false, false]);
        expect(shown()).toEqual([false, true]);
        expect(reported).toEqual([[false, true]]);
        expect(outcomes).toEqual([
          { status: 'rejected', reason: expect.any(AiContext.BindingNotSavedError) },
          { status: 'rejected', reason: expect.any(AiContext.BindingNotSavedError) },
        ]);

        // The refused change must not reach the feed later, once the store is back.
        yield* connect;
        yield* Effect.promise(() => db.flush());
        yield* Effect.promise(() => binder.sync());
        expect(shown()).toEqual([false, true]);
        expect(AiContext.isConnectionOn(yield* AiContext.boundConnections(feed), refused)).toBe(true);

        yield* Effect.promise(() => binder.setConnection(Ref.make(refused), false));
        yield* Effect.promise(() => binder.whenWritten());
        expect(shown()).toEqual([false, false]);
        expect(AiContext.isConnectionOn(yield* AiContext.boundConnections(feed), refused)).toBe(false);
        yield* Effect.promise(() => binder.close());
      })
        .pipe(Effect.scoped, Effect.provide(TestLayer))
        .pipe(Effect.runPromise);
    });

    test('skills and objects keep what was bound, and the same change can be made again', async ({ expect }) => {
      await Effect.gen(function* () {
        const { db } = yield* Database.Service;
        const feed = yield* Database.add(Feed.make());
        const runtime = yield* Effect.context<Database.Service>();
        const object = yield* Database.add(Obj.make(TypeA, {}));
        const skill = yield* Database.add(Skill.make({ key: 'org.dxos.skill.local', name: 'Local' }));
        const props = { skills: [Ref.make(skill)], objects: [Ref.make(object)] };
        const binder = new AiContext.Binder({ feed, runtime });
        yield* Effect.promise(() => binder.open());
        const shown = () => [...binder.getSkills(), ...binder.getObjects()].map(({ id }) => id);
        const saved = Effect.map(AiContext.readBindings(feed), ({ skills, objects }) => skills.size + objects.size);
        const refuse = (change: () => Promise<void>) =>
          Effect.gen(function* () {
            const connect = yield* closeFeedWrites(db);
            yield* Effect.promise(() => expect(change()).rejects.toThrow(AiContext.BindingNotSavedError));
            yield* connect;
          });

        yield* refuse(() => binder.bind(props));
        expect(shown()).toEqual([]);
        yield* Effect.promise(() => binder.bind(props));
        expect(shown()).toEqual([skill.id, object.id]);
        expect(yield* saved).toBe(2);

        yield* refuse(() => binder.unbind(props));
        expect(shown()).toEqual([skill.id, object.id]);
        yield* Effect.promise(() => binder.unbind(props));
        expect(shown()).toEqual([]);
        expect(yield* saved).toBe(0);
        yield* Effect.promise(() => binder.close());
      })
        .pipe(Effect.scoped, Effect.provide(TestLayer))
        .pipe(Effect.runPromise);
    });

    test('a holding binder keeps its bindings for the next flush', async ({ expect }) => {
      await Effect.gen(function* () {
        const { db } = yield* Database.Service;
        const feed = Feed.make();
        const runtime = yield* Effect.context<Database.Service>();
        const object = yield* Database.add(Obj.make(TypeA, {}));
        const binder = new AiContext.Binder({ feed, runtime, hold: true });
        yield* Effect.promise(() => binder.open());
        yield* Effect.promise(() => binder.bind({ objects: [Ref.make(object)] }));
        yield* Database.add(feed);

        const connect = yield* closeFeedWrites(db);
        yield* Effect.promise(() => expect(binder.flush()).rejects.toThrow());
        yield* connect;
        expect(binder.getObjects().map(({ id }) => id)).toEqual([object.id]);
        expect((yield* AiContext.readBindings(feed)).objects.size).toBe(0);

        yield* Effect.promise(() => binder.flush());
        expect((yield* AiContext.readBindings(feed)).objects.size).toBe(1);
        yield* Effect.promise(() => binder.close());
      })
        .pipe(Effect.scoped, Effect.provide(TestLayer))
        .pipe(Effect.runPromise);
    });
  });
});
