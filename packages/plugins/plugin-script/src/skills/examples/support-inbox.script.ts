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
import { MemoryService } from '@dxos/echo-memory';
import { Cursor } from '@dxos/link';
import { Pipeline, Source } from '@dxos/pipeline';
import { SupportStage } from '@dxos/pipeline-support';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';

// Messages per page: the Cursor advances after each one.
const PAGE = 20;

const SupportInbox = Operation.make({
  meta: { key: DXN.make('com.example.operation.supportInbox'), name: 'Support inbox' },
  // The routine binds its position Cursor as `cursor`; a test run has none and reads the whole feed.
  input: Source.Input.mapFields((fields) => ({ ...fields, cursor: Schema.optional(Ref.Ref(Cursor.Cursor)) })),
  output: Schema.Void,
  services: [Database.Service, MemoryService.MemoryService],
  // The stages make senders, organizations and tasks; a deployed function's database knows only the types it declares.
  types: [Cursor.Cursor, Organization.Organization, Person.Person, Task.Task],
});

export default SupportInbox.pipe(
  Operation.withHandler(({ cursor }) =>
    Effect.gen(function* () {
      const taskSet = yield* Database.query(Filter.type(TaskSet.TaskSet)).first.pipe(Effect.flatMap(Effect.fromOption));

      const mailbox = yield* Database.query(Filter.type(Mailbox)).first.pipe(Effect.flatMap(Effect.fromOption));
      const feed = yield* Database.load(mailbox.feed);

      // Only the mail past the routine's Cursor, in feed order; a run by hand has no Cursor, reads the whole feed and
      // advances nothing.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const range = position?.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(feed, Query.select(Filter.and(range, Filter.type(Message.Message)))).run;

      // The stages pass on what they found rather than the message, which holds its place in the feed.
      const positionOf = new Map(messages.map((message) => [message.id, Feed.getCursor(message)]));

      yield* Stream.fromIterable(messages).pipe(
        SupportStage.ingest(),
        SupportStage.entities(),
        SupportStage.facts(),
        SupportStage.triage({ taskSet }),
        Stream.grouped(PAGE),
        // Advance per page, once the stages have saved the page's work, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: taskSet.name,
          sink: (page) =>
            Effect.gen(function* () {
              if (position) {
                Cursor.advance(position, positionOf.get(page[page.length - 1].item.id));
                yield* Database.flush();
              }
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
    }),
  ),
);
