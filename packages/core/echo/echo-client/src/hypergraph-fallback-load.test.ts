//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Obj } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';
import { EID, EntityId } from '@dxos/keys';

import { type LoadBackend, type LoadOpState, type LoadResult } from './core-db/index.ts';
import { type EchoDatabase } from './proxy-db/index.ts';
import { EchoTestBuilder } from './testing/index.ts';

describe('fallback load backend', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({ types: [TestSchema.Person] }));
  });

  afterEach(async () => {
    await builder.close();
  });

  const resolve = (entityId: EntityId, source: 'working-set' | 'disk') =>
    db.graph
      .createRefResolver({ context: { space: db.spaceId } })
      .resolve(EID.make({ spaceId: db.spaceId, entityId }), { source });

  /** Holds one object, in memory or only behind a load. */
  const makeBackend = (object: Obj.Unknown, { cached }: { cached: boolean }): LoadBackend => {
    const answer = { result: object, strongDeps: [] };
    return {
      probe: () => (cached ? answer : undefined),
      load: (_uri, _source, set) => {
        queueMicrotask(() => set('ready', answer));
        return () => {};
      },
    };
  };

  /** Holds nothing in memory; its load reports what the test tells it to, even once cancelled. */
  const makeManualBackend = () => {
    const listeners: Parameters<LoadBackend['load']>[2][] = [];
    let active = false;
    const backend: LoadBackend = {
      probe: () => undefined,
      load: (_uri, _source, set) => {
        listeners.push(set);
        active = true;
        return () => {
          active = false;
        };
      },
    };
    return {
      backend,
      get active() {
        return active;
      },
      get invocations() {
        return listeners.length;
      },
      report: (state: LoadOpState, result?: LoadResult) => listeners.at(-1)?.(state, result),
      /** Reports as the given call of `load`, counted from 0. */
      reportAs: (invocation: number, state: LoadOpState, result?: LoadResult) => listeners[invocation]?.(state, result),
    };
  };

  test('a load held since before the registration is answered by the backend', async ({ expect }) => {
    const person = Obj.make(TestSchema.Person, { name: 'john' });
    const request = resolve(person.id, 'disk');
    expect(await request.wait()).toBeUndefined();

    db.graph.registerFallbackLoadBackend(db.spaceId, makeBackend(person, { cached: false }));
    await expect.poll(() => request.getResult()).toBe(person);
    request.abort();
  });

  test('a held working-set load takes only what the backend holds in memory', async ({ expect }) => {
    const person = Obj.make(TestSchema.Person, { name: 'john' });
    const request = resolve(person.id, 'working-set');
    expect(request.state).toBe('unavailable');

    db.graph.registerFallbackLoadBackend(db.spaceId, makeBackend(person, { cached: false }));
    await Promise.resolve();
    expect(request.state).toBe('unavailable');

    db.graph.registerFallbackLoadBackend(db.spaceId, makeBackend(person, { cached: true }));
    expect(request.getResult()).toBe(person);
    request.abort();
  });

  test('a replaced backend does not overwrite the answer of its replacement', async ({ expect }) => {
    const person = Obj.make(TestSchema.Person, { name: 'john' });
    const request = resolve(person.id, 'disk');
    expect(await request.wait()).toBeUndefined();

    const replaced = makeManualBackend();
    db.graph.registerFallbackLoadBackend(db.spaceId, replaced.backend);
    expect(replaced.active).toBe(true);

    db.graph.registerFallbackLoadBackend(db.spaceId, makeBackend(person, { cached: true }));
    expect(request.getResult()).toBe(person);

    replaced.report('unavailable');
    expect(request.state).toBe('ready');
    expect(request.getResult()).toBe(person);
    expect(replaced.active).toBe(false);
    request.abort();
  });

  test.for(['ready', 'unavailable'] as const)(
    'a settled load does not wait on the progress of a backend that ends %s',
    async (final, { expect }) => {
      const person = Obj.make(TestSchema.Person, { name: 'john' });
      const request = resolve(person.id, 'disk');
      expect(await request.wait()).toBeUndefined();

      const manual = makeManualBackend();
      db.graph.registerFallbackLoadBackend(db.spaceId, manual.backend);
      for (const progress of ['pending', 'requesting'] as const) {
        manual.report(progress);
        expect(request.state).toBe('unavailable');
        expect(await request.wait()).toBeUndefined();
      }

      manual.report(final, final === 'ready' ? { result: person, strongDeps: [] } : undefined);
      expect(request.state).toBe(final);
      expect(await request.wait()).toBe(final === 'ready' ? person : undefined);
      request.abort();
    },
  );

  describe.for(['retried', 'first'] as const)('a %s load pending in a backend', (kind) => {
    /** A request whose load the backend has started and not answered. */
    const startLoad = async (person: Obj.Unknown, { backend }: ReturnType<typeof makeManualBackend>) => {
      if (kind === 'first') {
        db.graph.registerFallbackLoadBackend(db.spaceId, backend);
        return resolve(person.id, 'disk');
      }
      const request = resolve(person.id, 'disk');
      await request.wait();
      db.graph.registerFallbackLoadBackend(db.spaceId, backend);
      return request;
    };

    test('settles unavailable when the backend is unregistered', async ({ expect }) => {
      const person = Obj.make(TestSchema.Person, { name: 'john' });
      const manual = makeManualBackend();
      const request = await startLoad(person, manual);
      await expect.poll(() => manual.active).toBe(true);

      db.graph.unregisterFallbackLoadBackend(db.spaceId, manual.backend);
      expect(manual.active).toBe(false);
      expect(request.state).toBe('unavailable');

      manual.report('ready', { result: person, strongDeps: [] });
      expect(request.state).toBe('unavailable');
      expect(await request.wait()).toBeUndefined();
      request.abort();
    });

    test.for([true, false])('takes the answer of a replacement (cached: %s)', async (cached, { expect }) => {
      const person = Obj.make(TestSchema.Person, { name: 'john' });
      const stale = Obj.make(TestSchema.Person, { name: 'jane' });
      const manual = makeManualBackend();
      const request = await startLoad(person, manual);
      await expect.poll(() => manual.active).toBe(true);

      db.graph.registerFallbackLoadBackend(db.spaceId, makeBackend(person, { cached }));
      expect(manual.active).toBe(false);
      manual.report('ready', { result: stale, strongDeps: [] });
      db.graph.unregisterFallbackLoadBackend(db.spaceId, manual.backend);

      await expect.poll(() => request.getResult()).toBe(person);
      manual.report('unavailable');
      expect(request.getResult()).toBe(person);
      request.abort();
    });

    test('ignores the first invocation of a backend registered again', async ({ expect }) => {
      const person = Obj.make(TestSchema.Person, { name: 'john' });
      const stale = Obj.make(TestSchema.Person, { name: 'jane' });
      const manual = makeManualBackend();
      const between = makeManualBackend();
      const request = await startLoad(person, manual);
      await expect.poll(() => manual.active).toBe(true);

      db.graph.registerFallbackLoadBackend(db.spaceId, between.backend);
      expect(between.active).toBe(true);
      db.graph.registerFallbackLoadBackend(db.spaceId, manual.backend);
      expect(between.active).toBe(false);
      expect(manual.invocations).toBe(2);

      manual.reportAs(0, 'ready', { result: stale, strongDeps: [] });
      expect(request.getResult()).toBeUndefined();
      manual.reportAs(1, 'ready', { result: person, strongDeps: [] });
      expect(request.getResult()).toBe(person);
      manual.reportAs(0, 'unavailable');
      expect(request.getResult()).toBe(person);
      request.abort();
    });

    test('keeps an answer given before the backend is unregistered', async ({ expect }) => {
      const person = Obj.make(TestSchema.Person, { name: 'john' });
      const manual = makeManualBackend();
      const request = await startLoad(person, manual);
      await expect.poll(() => manual.active).toBe(true);

      manual.report('ready', { result: person, strongDeps: [] });
      db.graph.unregisterFallbackLoadBackend(db.spaceId, manual.backend);
      manual.report('unavailable');
      expect(request.getResult()).toBe(person);
      request.abort();
    });
  });

  test.for([true, false])(
    'a load released during a synchronous answer is cancelled (registered first: %s)',
    async (registeredFirst, { expect }) => {
      const person = Obj.make(TestSchema.Person, { name: 'john' });
      let cancelled = false;
      const backend: LoadBackend = {
        probe: () => undefined,
        load: (_uri, _source, set) => {
          set('ready', { result: person, strongDeps: [] });
          request.abort();
          return () => {
            cancelled = true;
          };
        },
      };
      if (registeredFirst) {
        db.graph.registerFallbackLoadBackend(db.spaceId, backend);
      }
      const request = resolve(person.id, 'disk');
      if (!registeredFirst) {
        await request.wait();
        db.graph.registerFallbackLoadBackend(db.spaceId, backend);
      }
      await expect.poll(() => cancelled).toBe(true);
    },
  );

  test.for(['replaced', 'unregistered'] as const)(
    'a backend registered while another is %s takes every load',
    async (change, { expect }) => {
      const person = Obj.make(TestSchema.Person, { name: 'john' });
      const latest = makeBackend(person, { cached: false });
      const skipped = makeManualBackend();
      let started = 0;
      const first: LoadBackend = {
        probe: () => undefined,
        load: () => {
          started++;
          return () => db.graph.registerFallbackLoadBackend(db.spaceId, latest);
        },
      };
      db.graph.registerFallbackLoadBackend(db.spaceId, first);
      const requests = [EntityId.random(), EntityId.random()].map((entityId) => resolve(entityId, 'disk'));
      await expect.poll(() => started).toBe(2);

      if (change === 'replaced') {
        db.graph.registerFallbackLoadBackend(db.spaceId, skipped.backend);
      } else {
        db.graph.unregisterFallbackLoadBackend(db.spaceId, first);
      }
      for (const request of requests) {
        await expect.poll(() => request.getResult()).toBe(person);
        request.abort();
      }
      expect(skipped.invocations).toBe(0);
    },
  );

  test('a load of another space is left alone', async ({ expect }) => {
    const person = Obj.make(TestSchema.Person, { name: 'john' });
    const other = await builder.lastPeer?.createDatabase();
    const request = resolve(person.id, 'disk');
    await request.wait();

    db.graph.registerFallbackLoadBackend(other?.spaceId ?? db.spaceId, makeBackend(person, { cached: true }));
    expect(request.state).toBe('unavailable');
    request.abort();
  });

  test('unregistering a replaced backend keeps its replacement', async ({ expect }) => {
    const person = Obj.make(TestSchema.Person, { name: 'john' });
    const replaced = makeBackend(Obj.make(TestSchema.Person, { name: 'jane' }), { cached: true });
    const current = makeBackend(person, { cached: true });
    db.graph.registerFallbackLoadBackend(db.spaceId, replaced);
    db.graph.registerFallbackLoadBackend(db.spaceId, current);

    db.graph.unregisterFallbackLoadBackend(db.spaceId, replaced);
    expect(await resolve(EntityId.random(), 'disk').wait()).toBe(person);

    db.graph.unregisterFallbackLoadBackend(db.spaceId, current);
    expect(await resolve(EntityId.random(), 'disk').wait()).toBeUndefined();
  });
});
