//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Database, Feed, Ref, Tag } from '@dxos/echo';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as SystemTags from '@dxos/plugin-inbox/SystemTags';
import { TagIndex } from '@dxos/schema';
import { type Actor, Message, Task, TaskSet } from '@dxos/types';

//
// A small inbox beside an empty "Follow-ups" task list: the pipeline demo asks the assistant for a
// pipeline that files a task for each email that asks a question. Spec: `CONTENT.md`.
//

const reference = () => (process.env.NOW ? new Date(process.env.NOW) : new Date());

const person = (name: string, email: string): Actor.Actor => ({ role: 'user', name, email });

// Each sender writes from a company's domain, so a pipeline that extracts contacts finds three organizations.

export const PEOPLE: ReadonlyArray<Actor.Actor> = [
  person('Alice Park', 'alice@lumenlabs.example'),
  person('Bob Okafor', 'bob@northwind.example'),
  person('Carol Diaz', 'carol@quantahealth.example'),
];

const [alice, bob, carol] = PEOPLE;

/** Six messages, three of which ask a question. */
export const EMAIL_SEEDS: ReadonlyArray<{ from: Actor.Actor; subject: string; body: string; minutesAgo: number }> = [
  { from: alice, subject: 'Launch checklist', body: 'Here is the checklist for Thursday.', minutesAgo: 20 },
  { from: bob, subject: 'Invoice #1042', body: 'Can you approve the October invoice by Friday?', minutesAgo: 45 },
  { from: alice, subject: 'Re: Launch checklist', body: 'One more item: the press note.', minutesAgo: 70 },
  { from: carol, subject: 'Coffee next week', body: 'Are you free on Tuesday morning?', minutesAgo: 110 },
  { from: bob, subject: 'Re: Invoice #1042', body: 'Paid, thanks!', minutesAgo: 160 },
  { from: alice, subject: 'Slides for the board', body: 'Could you review the draft slides?', minutesAgo: 230 },
];

/** The name of the task list the pipeline files into. */
export const TASK_LIST = 'Follow-ups';

export type InboxResult = { mailbox: Mailbox.Mailbox };

export const Inbox: SampleSpace.Partial<InboxResult> = SampleSpace.partial('followUpsInbox', {
  schemas: [Feed.Feed, Mailbox.Mailbox, Message.Message, Tag.Tag, TagIndex.TagIndex],
  run: () =>
    Effect.gen(function* () {
      const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
      const feed = mailbox.feed.target;
      const index = mailbox.tags.target;
      if (!feed || !index) {
        return yield* Effect.fail(new SampleSpace.SampleSpaceError({ context: { reason: 'mailbox-incomplete' } }));
      }
      const now = (yield* SampleSpace.Clock).now.getTime();
      const messages = EMAIL_SEEDS.map((seed) =>
        Message.make({
          created: new Date(now - seed.minutesAgo * 60_000).toISOString(),
          sender: seed.from,
          blocks: [{ _tag: 'text', text: seed.body }],
          properties: { subject: seed.subject, to: 'me@example.com' },
        }),
      );
      // The mailbox's Inbox view lists only messages that carry the inbox tag, as synced mail does.
      yield* SampleSpace.tagBatch(
        messages.map((message) => ({ object: message, key: 'inbox' })),
        { index, resolve: (db) => SystemTags.findOrCreateSystemTag(db, 'inbox') },
      );
      yield* SampleSpace.appendToFeed(feed, messages);
      return { mailbox };
    }),
});

export type TasksResult = { taskSet: TaskSet.TaskSet };

export const Tasks: SampleSpace.Partial<TasksResult> = SampleSpace.partial('followUpsTasks', {
  schemas: [TaskSet.TaskSet, Task.Task],
  run: () =>
    Effect.gen(function* () {
      const taskSet = yield* Database.add(TaskSet.make({ name: TASK_LIST, description: 'What the mail asks of me.' }));
      // In a collection, so the list is one click away in the navtree.
      yield* SampleSpace.collection('Work', [Ref.make(taskSet)]);
      return { taskSet };
    }),
});

const partials = { inbox: Inbox, tasks: Tasks };

/** An inbox and an empty task list for what the mail asks. */
export const make = (): SampleSpace.Definition<typeof partials, void> =>
  SampleSpace.make({
    space: { name: 'Follow-ups', icon: 'check-square-offset', hue: 'indigo' },
    reference: reference(),
    partials,
    build: (partials) =>
      Effect.gen(function* () {
        yield* partials.inbox();
        yield* partials.tasks();
      }),
  });

export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({
    id: 'org.dxos.plugin-debug.template.follow-ups',
    description: 'An inbox and an empty Follow-ups task list that a pipeline files tasks into.',
    definition: make(),
  });
