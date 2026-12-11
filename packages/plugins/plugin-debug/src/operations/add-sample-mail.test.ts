//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter, Ref, Tag } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Tagging, TagIndex } from '@dxos/schema';
import { Message } from '@dxos/types';

import { DebugOperationHandlerSet } from '#operations';
import { DebugOperation } from '#types';

import { MAIL_DATASETS, generateMail } from '../samples/mail-datasets.ts';

const TestLayer = AssistantTestLayer({
  operationHandlers: DebugOperationHandlerSet.handlers,
  types: [Feed.Feed, Mailbox.Mailbox, Message.Message, Tag.Tag, TagIndex.TagIndex],
  disableLlmMemoization: true,
});

const DAY = 24 * 60 * 60 * 1000;

describe('AddSampleMail operation', () => {
  it.effect(
    "appends recent, uniquely identified messages to the mailbox's feed, cycling past the dataset",
    Effect.fnUntraced(
      function* ({ expect }) {
        const dataset: DebugOperation.SampleMailDataset = 'triage';
        const seeds = MAIL_DATASETS[dataset]();
        const count = seeds.length * 2 + 3;
        const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
        const before = Date.now();

        const { ids } = yield* Operation.invoke(DebugOperation.AddSampleMail, {
          mailbox: Ref.make(mailbox),
          dataset,
          count,
        });

        const feed = yield* Database.load(mailbox.feed);
        const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
        expect(ids).toHaveLength(count);
        expect(messages).toHaveLength(count);
        expect(new Set(messages.map((message) => message.id)).size).toBe(count);
        expect(new Set(messages.map((message) => message.id))).toEqual(new Set(ids));

        // Every message is dated in the recent past, never the future.
        for (const message of messages) {
          const created = Date.parse(message.created);
          expect(created).toBeLessThanOrEqual(Date.now());
          expect(created).toBeGreaterThan(before - 7 * DAY);
        }

        // Past the dataset's length the subjects repeat with a pass suffix, so no two are the same.
        const subjects = messages.map((message) => String(message.properties?.subject));
        expect(new Set(subjects).size).toBe(count);
        expect(subjects.filter((subject) => subject.endsWith(' (2)'))).toHaveLength(seeds.length);
        expect(subjects.filter((subject) => subject.endsWith(' (3)'))).toHaveLength(3);
        expect(new Set(messages.map((message) => message.sender.email))).toEqual(
          new Set(seeds.map((seed) => seed.sender.email)),
        );

        // Each message is in the inbox, as the sample spaces' own mail is.
        const index = yield* Database.load(mailbox.tags);
        for (const message of messages) {
          expect(Tagging.get(message, { index })).toHaveLength(1);
        }
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'dates mail added to a mailbox that already holds some after its newest message, so a feed cursor reaches it',
    Effect.fnUntraced(
      function* ({ expect }) {
        const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
        const dataset: DebugOperation.SampleMailDataset = 'triage';
        const invoke = (count: number) =>
          Operation.invoke(DebugOperation.AddSampleMail, { mailbox: Ref.make(mailbox), dataset, count });

        yield* invoke(20);
        const feed = yield* Database.load(mailbox.feed);
        const first = yield* Feed.query(feed, Filter.type(Message.Message)).run;
        const newest = Math.max(...first.map((message) => Date.parse(message.created)));

        const { ids } = yield* invoke(5);
        const all = yield* Feed.query(feed, Filter.type(Message.Message)).run;
        const added = all.filter((message) => ids.includes(message.id));
        expect(added).toHaveLength(5);
        for (const message of added) {
          const created = Date.parse(message.created);
          expect(created).toBeGreaterThan(newest);
          expect(created).toBeLessThanOrEqual(Date.now());
        }
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'waits out mail from the last moment, so the new mail still falls between it and now',
    Effect.fnUntraced(
      function* ({ expect }) {
        const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
        const feed = yield* Database.load(mailbox.feed);
        // Dated just ahead of the clock, as mail that arrived a moment ago can be after clock skew.
        const newest = Date.now() + 50;
        yield* Database.appendToFeed(feed, [
          Message.make({
            created: new Date(newest).toISOString(),
            sender: { email: 'early@example.com' },
            blocks: [{ _tag: 'text', text: 'Just in.' }],
          }),
        ]);

        const dataset: DebugOperation.SampleMailDataset = 'triage';
        const { ids } = yield* Operation.invoke(DebugOperation.AddSampleMail, {
          mailbox: Ref.make(mailbox),
          dataset,
          count: 5,
        });
        const added = (yield* Feed.query(feed, Filter.type(Message.Message)).run).filter((message) =>
          ids.includes(message.id),
        );
        expect(added).toHaveLength(5);
        const after = Date.now();
        for (const message of added) {
          const created = Date.parse(message.created);
          expect(created).toBeGreaterThan(newest);
          expect(created).toBeLessThanOrEqual(after);
        }
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'refuses to date mail after a time that leaves no room before now',
    Effect.fnUntraced(function* ({ expect }) {
      const seeds = MAIL_DATASETS.triage();
      expect(() => generateMail({ seeds, count: 5, now: 1_000, after: 997 })).toThrow(/at least 5 ms later/);
      const messages = generateMail({ seeds, count: 5, now: 1_006, after: 1_000 });
      expect(new Set(messages.map((message) => message.created)).size).toBe(5);
      for (const message of messages) {
        expect(Date.parse(message.created)).toBeGreaterThan(1_000);
        expect(Date.parse(message.created)).toBeLessThan(1_006);
      }
    }),
  );

  it.effect(
    'reads every dataset from its sample space',
    Effect.fnUntraced(function* ({ expect }) {
      for (const dataset of DebugOperation.SampleMailDataset.literals) {
        const seeds = MAIL_DATASETS[dataset]();
        expect(seeds.length, dataset).toBeGreaterThan(0);
        for (const seed of seeds) {
          expect(seed.subject, dataset).not.toBe('');
          expect(seed.body, dataset).not.toBe('');
          expect(seed.sender.email, dataset).toMatch(/@/);
        }
      }
    }),
  );
});
