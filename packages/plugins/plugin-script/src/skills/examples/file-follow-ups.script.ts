//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import { Annotation, Database, DXN, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { Pipeline, Stage } from '@dxos/pipeline';
import { Message, TaskSet } from '@dxos/types';

const FileFollowUps = Operation.make({
  meta: { key: DXN.make('com.example.operation.fileFollowUps'), name: 'File follow-ups' },
  input: Schema.Struct({}),
  output: Schema.Struct({ filed: Schema.Number }),
  services: [Database.Service],
});

// The mailbox field this script reads, since the mailbox type lives in its plugin.
const Mailbox = Schema.Struct({ feed: Ref.Ref(Feed.Feed) });

export default FileFollowUps.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const [mailbox]: unknown[] = yield* Database.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run;
      const taskSets = yield* Database.query(Filter.type(TaskSet.TaskSet)).run;
      const followUps = taskSets.find((taskSet) => taskSet.name === 'Follow-ups');
      if (!Schema.is(Mailbox)(mailbox) || followUps === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox and a "Follow-ups" task list.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // 1. Read from a cursor: only the items after the last one processed, whose cursor is kept on the object
      // this script writes.
      const begin = Annotation.get(followUps, Feed.CursorAnnotation).pipe(Option.getOrElse(() => Feed.START));
      const messages = yield* Feed.query(feed, Filter.and(Filter.type(Message.Message), Filter.feedCursor({ begin })))
        .run;
      const last = messages.at(-1);
      if (last === undefined) {
        return { filed: 0 };
      }

      // 2. Process the items with a pipeline: each stage one step, the sink the one place that writes.
      const filed: string[] = [];
      yield* Stream.fromIterable(messages).pipe(
        Stage.filter('asks-a-question', (message: Message.Message) => Message.extractText(message).includes('?')),
        Stage.map('title', (message: Message.Message) =>
          Effect.succeed(`Reply to ${message.sender.name ?? message.sender.email ?? 'sender'}`),
        ),
        Pipeline.run({
          // 3. Add to what the object already holds: addTask appends to the list.
          sink: (title) =>
            Effect.sync(() => {
              TaskSet.addTask(db, followUps, title);
              filed.push(title);
            }),
        }),
      );

      // 4. Save the cursor, so the next run starts after the last item read here.
      const cursor = Feed.getCursor(last);
      if (cursor) {
        Obj.update(followUps, (followUps) => {
          Annotation.set(followUps, Feed.CursorAnnotation, cursor);
        });
      }

      console.log('filed', filed.length, 'follow-ups');
      return { filed: filed.length };
    }),
  ),
);
