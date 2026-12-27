//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Registry from 'effect/reactivity/AtomRegistry';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, Feed, Filter, Obj, Tag } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { TagIndex } from '@dxos/schema';
import { Message } from '@dxos/types';

import { Builder } from '../testing/builder.ts';
import * as Mailbox from './Mailbox.ts';
import * as SystemTags from './SystemTags.ts';

describe('SystemTags', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('tag atom family reflects a canonical system tag membership per message', async ({ expect }) => {
    const { db } = await builder.createDatabase({
      types: [Feed.Feed, Tag.Tag, Mailbox.Mailbox, Message.Message, TagIndex.TagIndex],
    });
    const mailbox = db.add(Mailbox.make());
    await db.flush();
    const feed = mailbox.feed!.target!;

    const { messages } = new Builder().createMessages(1).build();
    const [message] = messages;
    await EffectEx.runAndForwardErrors(Feed.append(feed, [message]).pipe(Effect.provide(Database.layer(db))));

    const starredTag = await SystemTags.findOrCreateSystemTag(db, 'starred');
    const starredUri = Obj.getURI(starredTag).toString();
    const toggleStar = () =>
      EffectEx.runAndForwardErrors(
        SystemTags.toggleTag(mailbox, message, 'starred').pipe(Effect.provide(Database.layer(db))),
      );
    await toggleStar();

    const starred = SystemTags.tagAtom(mailbox.tags!.target!, starredUri);
    const registry = Registry.make();
    expect(registry.get(starred(message.id))).toBe(true);

    await toggleStar();
    expect(registry.get(starred(message.id))).toBe(false);
  });

  test('removeTag marks messages read without creating a tag or index', async ({ expect }) => {
    const { db } = await builder.createDatabase({
      types: [Feed.Feed, Tag.Tag, Mailbox.Mailbox, Message.Message, TagIndex.TagIndex],
    });
    const mailbox = db.add(Mailbox.make());
    await db.flush();
    const { messages } = new Builder().createMessages(2).build();
    const run = <A, E>(effect: Effect.Effect<A, E, Database.Service>) =>
      EffectEx.runAndForwardErrors(effect.pipe(Effect.provide(Database.layer(db))));

    // No `unread` tag yet: nothing to remove, and nothing is created.
    expect(await run(SystemTags.removeTag(mailbox, messages, 'unread'))).toBe(0);
    expect(await db.query(Filter.type(Tag.Tag)).run()).toHaveLength(0);

    await run(SystemTags.applyTagToAll(mailbox, messages, 'unread'));
    const unreadUri = Obj.getURI(await SystemTags.findOrCreateSystemTag(db, 'unread')).toString();
    const index = mailbox.tags?.target;
    expect(index).toBeDefined();
    const unread = SystemTags.tagAtom(index, unreadUri);
    const registry = Registry.make();
    expect(registry.get(unread(messages[0].id))).toBe(true);

    expect(await run(SystemTags.removeTag(mailbox, [messages[0]], 'unread'))).toBe(1);
    expect(registry.get(unread(messages[0].id))).toBe(false);
    expect(registry.get(unread(messages[1].id))).toBe(true);
    expect(await run(SystemTags.removeTag(mailbox, [messages[0]], 'unread'))).toBe(0);
  });
});
