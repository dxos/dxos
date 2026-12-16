//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter, Query, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Pipeline, Source, Stage } from '@dxos/pipeline';
import { Message, TaskSet } from '@dxos/types';

// Messages per page: the Cursor advances after each one.
const PAGE = 20;

const FileFollowUps = Operation.make({
  meta: { key: DXN.make('com.example.operation.fileFollowUps'), name: 'File follow-ups' },
  // The routine binds its position Cursor as `cursor`; a run outside a routine has none and reads the whole feed.
  input: Source.Input.mapFields((fields) => ({ ...fields, cursor: Schema.optional(Ref.Ref(Cursor.Cursor)) })),
  output: Schema.Struct({ filed: Schema.Number }),
  services: [Database.Service],
  // A deployed function's database knows only the types it declares, and the script writes the Cursor.
  types: [Cursor.Cursor],
});

const titleOf = (message: Message.Message): string =>
  `Reply to ${message.sender.name ?? message.sender.email ?? 'sender'}: ${Message.extractText(message).split('\n')[0]}`;

export default FileFollowUps.pipe(
  Operation.withHandler(({ cursor }) =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const [mailbox] = yield* Database.query(Filter.type(Mailbox)).run;
      const taskSets = yield* Database.query(Filter.type(TaskSet.TaskSet)).run;
      const followUps = taskSets.find((taskSet) => taskSet.name === 'Follow-ups');
      if (mailbox === undefined || followUps === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox and a "Follow-ups" task list.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // 1. Read only the messages past the routine's Cursor, in feed order, so a run never works on a message twice.
      //    A run by hand has no Cursor: it reads the whole feed and advances nothing.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const range = position?.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(feed, Query.select(Filter.and(range, Filter.type(Message.Message)))).run;

      // 2. Skip what an earlier run already did, before any costly step: a follow-up already in the list (filed before
      //    the Cursor was reset) is not filed again. The list holds refs to its tasks, and a run starts with none of
      //    them loaded: load them before reading titles.
      const listed = new Set((yield* TaskSet.loadTasks(followUps)).map((task) => task.title));
      const filed: string[] = [];

      // 3. Process the items with a pipeline: each stage one step, and the sink the one place that writes. The sink
      //    takes a page at a time: it files the page's tasks, then advances the Cursor past the page, so a run that
      //    fails later keeps the pages it finished.
      yield* Stream.fromIterable(messages).pipe(
        Stage.filter('asks-a-question', (message: Message.Message) => Message.extractText(message).includes('?')),
        Stage.filter('not-filed', (message: Message.Message) => !listed.has(titleOf(message))),
        Stream.grouped(PAGE),
        Pipeline.run({
          name: followUps.name,
          sink: (page) =>
            Effect.gen(function* () {
              for (const message of page) {
                TaskSet.addTask(db, followUps, titleOf(message));
                filed.push(titleOf(message));
              }
              // Tells the run the sink made these tasks, which the pipeline shows beside the pages it passed.
              yield* Stage.created(page.length);
              if (position) {
                Cursor.advance(position, Feed.getCursor(page[page.length - 1]));
              }
              yield* Database.flush();
            }),
        }),
        Effect.onError((cause) =>
          Effect.gen(function* () {
            if (position && !Cause.hasInterruptsOnly(cause)) {
              Cursor.recordError(position, Cause.pretty(cause).slice(0, 500));
              yield* Database.flush();
            }
          }),
        ),
      );
      // The stages may drop messages, so the last page can end before the last message read; a run with nothing new
      // still records that it ran.
      if (position) {
        Cursor.advance(position, messages.length > 0 ? Feed.getCursor(messages[messages.length - 1]) : undefined);
        yield* Database.flush();
      }

      console.log('filed', filed.length, 'follow-ups');
      return { filed: filed.length };
    }),
  ),
);
