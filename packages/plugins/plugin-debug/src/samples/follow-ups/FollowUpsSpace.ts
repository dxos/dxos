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
import * as Kanban from '@dxos/plugin-kanban/Kanban';
import * as KanbanConstants from '@dxos/plugin-kanban/KanbanConstants';
import { TagIndex } from '@dxos/schema';
import { type Actor, Message, Task, TaskSet } from '@dxos/types';

//
// A small inbox beside an empty "Follow-ups" task list and an empty "Sales funnel" board: the pipeline demo asks the
// assistant for a pipeline that files a task for each email that asks a question. Spec: `CONTENT.md`.
//

const reference = () => (process.env.NOW ? new Date(process.env.NOW) : new Date());

const person = (name: string, email: string): Actor.Actor => ({ role: 'user', name, email });

/** The user's own address; the mailbox is named after it, as a synced account's mailbox is. */
export const MAILBOX_ADDRESS = 'me@example.com';

const me = person('Me', MAILBOX_ADDRESS);

// Each sender writes from a company's domain. The user corresponds with the first three (two replied, one was written
// to), so a contacts stage saves them and skips the newsletter and the cold pitch.

export const PEOPLE: ReadonlyArray<Actor.Actor> = [
  person('Alice Park', 'alice@lumenlabs.example'),
  person('Bob Okafor', 'bob@northwind.example'),
  person('Carol Diaz', 'carol@quantahealth.example'),
  person('Dan Reyes', 'dan@growthloop.example'),
  person('Cloud Weekly', 'news@cloudweekly.example'),
];

const [alice, bob, carol, dan, newsletter] = PEOPLE;

export type EmailSeed = {
  from: Actor.Actor;
  /** Defaults to the user; a message to anyone else is one the user sent. */
  to?: Actor.Actor;
  /** Shared by a message and its replies, as a synced thread id is. */
  thread: string;
  subject: string;
  body: string;
  minutesAgo: number;
  listUnsubscribe?: string;
};

/** Nine messages, three of which ask a question; the last is one the user sent. */
export const EMAIL_SEEDS: ReadonlyArray<EmailSeed> = [
  {
    from: alice,
    thread: 'launch',
    subject: 'Re: Launch checklist',
    body: 'One more item: the press note.',
    minutesAgo: 20,
  },
  { from: bob, thread: 'invoice', subject: 'Re: Invoice #1042', body: 'Paid, thanks!', minutesAgo: 30 },
  {
    from: bob,
    thread: 'invoice',
    subject: 'Invoice #1042',
    body: 'Can you approve the October invoice by Friday?',
    minutesAgo: 45,
  },
  {
    from: alice,
    thread: 'launch',
    subject: 'Launch checklist',
    body: 'Here is the checklist for Thursday.',
    minutesAgo: 70,
  },
  {
    from: newsletter,
    thread: 'cloud',
    subject: 'This week in cloud',
    body: 'Five launches worth a look this week.',
    minutesAgo: 90,
    listUnsubscribe: '<https://cloudweekly.example/unsubscribe>',
  },
  {
    from: carol,
    thread: 'coffee',
    subject: 'Coffee next week',
    body: 'Are you free on Tuesday morning?',
    minutesAgo: 110,
  },
  {
    from: dan,
    thread: 'leads',
    subject: 'More qualified leads',
    body: 'We help sales teams double their qualified leads in a quarter. Happy to send a short case study.',
    minutesAgo: 140,
  },
  {
    from: alice,
    thread: 'slides',
    subject: 'Slides for the board',
    body: 'Could you review the draft slides?',
    minutesAgo: 230,
  },
  {
    from: me,
    to: carol,
    thread: 'intro',
    subject: 'Quanta Health intro',
    body: "Good to meet you at the summit. Let's find a time to talk next week.",
    minutesAgo: 300,
  },
];

/** The name of the task list the pipeline files into. */
export const TASK_LIST = 'Follow-ups';

export type InboxResult = { mailbox: Mailbox.Mailbox };

export const Inbox: SampleSpace.Partial<InboxResult> = SampleSpace.partial('followUpsInbox', {
  schemas: [Feed.Feed, Mailbox.Mailbox, Message.Message, Tag.Tag, TagIndex.TagIndex],
  run: () =>
    Effect.gen(function* () {
      const mailbox = yield* Database.add(Mailbox.make({ name: MAILBOX_ADDRESS }));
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
          threadId: `thread-${seed.thread}`,
          blocks: [{ _tag: 'text', text: seed.body }],
          properties: {
            subject: seed.subject,
            to: (seed.to ?? me).email,
            ...(seed.listUnsubscribe ? { listUnsubscribe: seed.listUnsubscribe } : {}),
          },
        }),
      );
      // The mailbox's Inbox view lists only messages that carry the inbox tag, as synced mail does; sent mail has none.
      const received = messages.filter((message) => message.sender?.email !== MAILBOX_ADDRESS);
      yield* SampleSpace.tagBatch(
        received.map((message) => ({ object: message, key: 'inbox' })),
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

/** The name of the board a funnel stage keeps organizations on. */
export const FUNNEL = 'Sales funnel';

/** The funnel's columns, in board order; an items kanban titles each column by its key. */
export const FUNNEL_STAGES = ['Lead', 'Qualified', 'Proposal', 'Won', 'Lost'] as const;

export type FunnelResult = { kanban: Kanban.Kanban };

/** An empty board: `Organization` has no stage field, so the arrangement alone places each card. */
export const Funnel: SampleSpace.Partial<FunnelResult> = SampleSpace.partial('followUpsFunnel', {
  schemas: [Kanban.Kanban],
  run: () =>
    Effect.gen(function* () {
      const kanban = yield* Database.add(
        Kanban.makeItems({
          name: FUNNEL,
          description: 'Where each company I work with stands.',
          pivotField: '',
          arrangement: {
            order: [...FUNNEL_STAGES],
            columns: {
              // Hidden because a stage only adds an organization to a named column.
              [KanbanConstants.UNCATEGORIZED_VALUE]: { ids: [], hidden: true },
              ...Object.fromEntries(FUNNEL_STAGES.map((stage) => [stage, { ids: [] }])),
            },
          },
        }),
      );
      yield* SampleSpace.collection('Sales', [Ref.make(kanban)]);
      return { kanban };
    }),
});

const partials = { funnel: Funnel, inbox: Inbox, tasks: Tasks };

/** An inbox, an empty task list for what the mail asks, and an empty sales funnel. */
export const make = (): SampleSpace.Definition<typeof partials, void> =>
  SampleSpace.make({
    space: { name: 'Follow-ups', icon: 'check-square-offset', hue: 'indigo' },
    reference: reference(),
    partials,
    build: (partials) =>
      Effect.gen(function* () {
        yield* partials.inbox();
        yield* partials.tasks();
        yield* partials.funnel();
      }),
  });

export const makeTemplate = (): AppCapabilities.SpaceTemplate =>
  SampleSpace.makeTemplate({
    id: 'org.dxos.plugin-debug.template.follow-ups',
    description: 'An inbox, an empty Follow-ups task list that a pipeline files tasks into, and an empty Sales funnel.',
    definition: make(),
  });
