//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, DXN, Feed, Obj, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { feedHeadPositionAtom, markFeedRead } from '@dxos/schema';

import * as Agent from './Agent.ts';

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({ text: Schema.String }),
) {}

describe('Agent.unreadAtom', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('a companion session with unread items marks itself and its subject', async ({ expect }) => {
    await using peer = await builder.createPeer({
      types: [Feed.Feed, Agent.Session, Note],
      assignQueuePositions: true,
    });
    const db = await peer.createDatabase();
    const feed = db.add(Feed.make());
    const session = db.add(Agent.makeSession({ feed: Ref.make(feed) }));
    const subject = db.add(Obj.make(Note, { text: 'Launch plan' }));
    Agent.linkCompanion({ session, subject });
    await db.flush();

    const append = (text: string) =>
      EffectEx.runPromise(Feed.append(feed, [Obj.make(Note, { text })]).pipe(Effect.provide(Database.layer(db))));
    const registry = Registry.make();
    const head = feedHeadPositionAtom(feed);
    registry.mount(head);
    const read = () => markFeedRead(feed, registry.get(head));
    const unread = () => [Agent.unreadAtom(session), Agent.unreadAtom(subject)].map((atom) => registry.get(atom));
    registry.mount(Agent.unreadAtom(session));
    registry.mount(Agent.unreadAtom(subject));

    read();
    await append('reply');
    await expect.poll(() => registry.get(head)).toBe(0);
    await expect.poll(unread).toEqual([true, true]);

    read();
    await expect.poll(unread).toEqual([false, false]);
  });
});
