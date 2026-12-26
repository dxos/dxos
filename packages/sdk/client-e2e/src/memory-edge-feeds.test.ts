//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, expect, onTestFinished, test } from 'vitest';

import { type Client } from '@dxos/client';
import { MemoryEdgeFeeds } from '@dxos/client-services/testing';
import { type Space } from '@dxos/client/echo';
import { TestSchema, createInitializedClientsWithContext, performInvitation, waitForSpace } from '@dxos/client/testing';
import { Context } from '@dxos/context';
import { Database, Feed, Filter, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';

describe('MemoryEdgeFeeds', () => {
  test('carries what each client appends to a feed to the others', async () => {
    const feedRelay = new MemoryEdgeFeeds();
    const ctx = new Context();
    onTestFinished(async () => {
      await ctx.dispose();
      await feedRelay.close();
    });
    const [client1, client2] = await createInitializedClientsWithContext(ctx, 2, { serviceConfig: { feedRelay } });
    for (const client of [client1, client2]) {
      await client.addTypes([Feed.Feed, TestSchema.TextV0Type]);
    }
    const space1 = await createSpace(client1);
    await Promise.all(performInvitation({ host: space1, guest: client2.spaces }));
    const space2 = await waitForSpace(client2, space1.key, { ready: true });

    const feed1 = space1.db.add(Feed.make({ name: 'chat' }));
    await append(space1, feed1, 'from 1');
    await expect.poll(() => space2.db.query(Filter.id(feed1.id)).run(), { timeout: 10_000 }).toHaveLength(1);
    const [feed2] = await space2.db.query(Filter.type(Feed.Feed, { name: 'chat' })).run();
    invariant(feed2);
    // Well inside the syncer's poll interval, so only the relay's hint can bring it in time.
    await expect.poll(() => read(space2, feed2), { timeout: 3_000 }).toEqual(['from 1']);

    await append(space2, feed2, 'from 2');
    await expect.poll(() => read(space1, feed1), { timeout: 3_000 }).toEqual(['from 1', 'from 2']);
  });
});

const createSpace = async (client: Client): Promise<Space> => {
  const space = await client.spaces.create();
  await space.waitUntilReady();
  return space;
};

const append = (space: Space, feed: Feed.Feed, content: string) =>
  EffectEx.runPromise(
    Feed.append(feed, [Obj.make(TestSchema.TextV0Type, { content })]).pipe(Effect.provide(Database.layer(space.db))),
  );

const read = async (space: Space, feed: Feed.Feed): Promise<string[]> => {
  const items = await EffectEx.runPromise(
    Feed.query(feed, Filter.type(TestSchema.TextV0Type)).run.pipe(Effect.provide(Database.layer(space.db))),
  );
  return items.map(({ content }) => content);
};
