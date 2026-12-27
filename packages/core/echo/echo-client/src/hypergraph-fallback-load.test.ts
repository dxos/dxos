//
// Copyright 2026 DXOS.org
//

import { afterEach, beforeEach, describe, test } from 'vitest';

import { Obj } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';
import { EID, EntityId } from '@dxos/keys';

import { type LoadBackend } from './core-db/index.ts';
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
