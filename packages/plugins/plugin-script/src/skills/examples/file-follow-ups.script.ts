//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter } from '@dxos/echo';
import { Pipeline, Stage } from '@dxos/pipeline';
import { Message, TaskSet } from '@dxos/types';

const FileFollowUps = Operation.make({
  meta: { key: DXN.make('com.example.operation.fileFollowUps'), name: 'File follow-ups' },
  input: Schema.Struct({}),
  output: Schema.Struct({ filed: Schema.Number }),
  services: [Database.Service],
});

export default FileFollowUps.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const [mailbox] = yield* Database.query(Filter.type(Mailbox)).run;
      const taskSets = yield* Database.query(Filter.type(TaskSet.TaskSet)).run;
      const followUps = taskSets.find((taskSet) => taskSet.name === 'Follow-ups');
      if (mailbox === undefined || followUps === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox and a "Follow-ups" task list.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // 1. Read the feed.
      const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;

      // 2. Process the items with a pipeline: each stage one step, the sink the one place that writes.
      // 3. Skip what an earlier run already did: a follow-up already in the list is not filed again.
      // Load each task: on EDGE the script's database holds only what it asked for, so a ref is not resolved yet.
      const tasks = yield* Effect.forEach(followUps.tasks, (ref) => Effect.promise(() => ref.tryLoad()));
      const listed = new Set(tasks.map((task) => task?.title));
      const filed: string[] = [];
      yield* Stream.fromIterable(messages).pipe(
        Stage.filter('asks-a-question', (message: Message.Message) => Message.extractText(message).includes('?')),
        Stage.map('title', (message: Message.Message) =>
          Effect.succeed(
            `Reply to ${message.sender.name ?? message.sender.email ?? 'sender'}: ${Message.extractText(message).split('\n')[0]}`,
          ),
        ),
        Stage.filter('not-filed', (title: string) => !listed.has(title)),
        Pipeline.run({
          name: followUps.name,
          sink: (title) =>
            Effect.sync(() => {
              TaskSet.addTask(db, followUps, title);
              filed.push(title);
              // Tells the run this stage made a task, which the pipeline shows beside the items it passed.
            }).pipe(Effect.andThen(Stage.created())),
        }),
      );

      console.log('filed', filed.length, 'follow-ups');
      return { filed: filed.length };
    }),
  ),
);
