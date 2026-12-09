//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, Feed, Tag } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EntityId } from '@dxos/keys';
import { TagIndex } from '@dxos/schema';
import { Message } from '@dxos/types';

import * as Mailbox from './Mailbox.ts';
import * as Topics from './Topics.ts';

describe('Topics', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const setup = async () => {
    const { db } = await builder.createDatabase({
      types: [Feed.Feed, Tag.Tag, Mailbox.Mailbox, Message.Message, TagIndex.TagIndex],
    });
    const mailbox = db.add(Mailbox.make());
    await db.flush();
    const run = <A, E>(effect: Effect.Effect<A, E, Database.Service>) =>
      EffectEx.runAndForwardErrors(effect.pipe(Effect.provide(Database.layer(db))));
    const getIndex = () => {
      const index = mailbox.tags?.target;
      if (!index) {
        throw new Error('Mailbox has no tag index.');
      }
      return TagIndex.bind(index);
    };
    const membersOf = (tag: Tag.Tag) => getIndex().objects(Topics.getUri(tag));
    return { db, mailbox, run, getIndex, membersOf };
  };

  test('makeLabel strips reply prefixes and shortens long subjects', ({ expect }) => {
    expect(Topics.makeLabel('Re: Fwd: Quarterly plan')).toBe('Quarterly plan');
    expect(Topics.makeLabel('  ')).toBe(Topics.DEFAULT_LABEL);
    expect(Topics.makeLabel(undefined)).toBe(Topics.DEFAULT_LABEL);
    const long = Topics.makeLabel('a'.repeat(100));
    expect(long.length).toBe(40);
    expect(long.endsWith('…')).toBe(true);
  });

  test('allocate places an item by its newest topiced message and keeps arrival order', ({ expect }) => {
    const items = [
      { id: 'thread-1', messages: ['m1', 'm2'] },
      { id: 'thread-2', messages: ['m3'] },
      { id: 'thread-3', messages: ['m4', 'm5'] },
    ];
    const members = new Map([
      ['topic-a', ['m2']],
      ['topic-b', ['m4', 'm5', 'm3']],
    ]);
    const { unsorted, topics } = Topics.allocate(
      items,
      ['topic-a', 'topic-b', 'topic-c'],
      members,
      (item) => item.messages,
    );
    expect(unsorted).toEqual([]);
    expect(topics.get('topic-a')?.map((item) => item.id)).toEqual(['thread-1']);
    expect(topics.get('topic-b')?.map((item) => item.id)).toEqual(['thread-2', 'thread-3']);
    expect(topics.get('topic-c')).toEqual([]);
  });

  test('allocate leaves items whose messages carry no topic unsorted', ({ expect }) => {
    const { unsorted, topics } = Topics.allocate(['m1', 'm2'], ['topic-a'], new Map([['other', ['m1']]]), (id) => [id]);
    expect(unsorted).toEqual(['m1', 'm2']);
    expect(topics.get('topic-a')).toEqual([]);
  });

  test('create appends a column once per label', async ({ expect }) => {
    const { mailbox, run } = await setup();
    const first = await run(Topics.create(mailbox, 'Hiring'));
    await run(Topics.create(mailbox, 'Launch'));
    const again = await run(Topics.create(mailbox, 'hiring'));
    expect(again.id).toBe(first.id);
    expect(Topics.getTags(mailbox).map((tag) => tag.label)).toEqual(['Hiring', 'Launch']);
    expect(Topics.getTags(mailbox)[0].hue).toBeDefined();
  });

  test('assign moves messages between topics and back to unsorted', async ({ expect }) => {
    const { mailbox, run, membersOf } = await setup();
    const hiring = await run(Topics.create(mailbox, 'Hiring'));
    const launch = await run(Topics.create(mailbox, 'Launch'));
    const [m1, m2] = [EntityId.random(), EntityId.random()];

    await run(Topics.assign(mailbox, [m1, m2], Topics.getUri(hiring)));
    expect([...membersOf(hiring)]).toEqual([m1, m2]);

    await run(Topics.assign(mailbox, [m2], Topics.getUri(launch)));
    expect([...membersOf(hiring)]).toEqual([m1]);
    expect([...membersOf(launch)]).toEqual([m2]);

    await run(Topics.assign(mailbox, [m1, m2], undefined));
    expect([...membersOf(hiring)]).toEqual([]);
    expect([...membersOf(launch)]).toEqual([]);
  });

  test('assign leaves non-topic tags alone', async ({ expect }) => {
    const { db, mailbox, run, getIndex } = await setup();
    const hiring = await run(Topics.create(mailbox, 'Hiring'));
    const label = db.add(Tag.make({ label: 'Receipts' }));
    const index = getIndex();
    const m1 = EntityId.random();
    index.setTag(Topics.getUri(label), m1);

    await run(Topics.assign(mailbox, [m1], Topics.getUri(hiring)));
    await run(Topics.assign(mailbox, [m1], undefined));
    expect([...index.objects(Topics.getUri(label))]).toEqual([m1]);
  });

  test('remove drops the column and unsorts its messages', async ({ expect }) => {
    const { mailbox, run, membersOf } = await setup();
    const hiring = await run(Topics.create(mailbox, 'Hiring'));
    await run(Topics.create(mailbox, 'Launch'));
    await run(Topics.assign(mailbox, [EntityId.random()], Topics.getUri(hiring)));

    await run(Topics.remove(mailbox, Topics.getUri(hiring)));
    expect(Topics.getTags(mailbox).map((tag) => tag.label)).toEqual(['Launch']);
    expect([...membersOf(hiring)]).toEqual([]);
  });

  test('move reorders columns', async ({ expect }) => {
    const { mailbox, run } = await setup();
    await run(Topics.create(mailbox, 'A'));
    await run(Topics.create(mailbox, 'B'));
    const c = await run(Topics.create(mailbox, 'C'));

    Topics.move(mailbox, Topics.getUri(c), 0);
    expect(Topics.getTags(mailbox).map((tag) => tag.label)).toEqual(['C', 'A', 'B']);
    Topics.move(mailbox, Topics.getUri(c), 10);
    expect(Topics.getTags(mailbox).map((tag) => tag.label)).toEqual(['A', 'B', 'C']);
  });
});
