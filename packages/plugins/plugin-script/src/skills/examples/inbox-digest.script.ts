//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import AddSummary from 'dxn:org.dxos.operation.inbox.addSummary' with { type: 'dx-operation' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Feed, Filter, Query, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';

// The Inbox skill's `summaries` resource holds the prompt the mailbox's own summarizer uses.
const SUMMARY_PROMPT = 'Summarize this email conversation in two sentences: what it is about and where it stands.';

// Messages per page: the Cursor advances after each one.
const PAGE = 20;

const InboxDigest = Operation.make({
  meta: { key: DXN.make('com.example.operation.inboxDigest'), name: 'Inbox digest' },
  // The routine binds its position Cursor as `cursor`; a run outside a routine has none and reads the whole feed.
  input: Source.Input.mapFields((fields) => ({ ...fields, cursor: Schema.optional(Ref.Ref(Cursor.Cursor)) })),
  output: Schema.Struct({
    read: Schema.Number,
    rejected: Schema.Record(Schema.String, Schema.Number),
  }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the stages make these.
  types: [Cursor.Cursor, Organization.Organization, Person.Person, Task.Task, TaskSet.TaskSet],
});

export default InboxDigest.pipe(
  Operation.withHandler(({ cursor }) =>
    Effect.gen(function* () {
      const [mailbox] = yield* Database.query(Filter.type(Mailbox)).run;
      if (mailbox === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox.'));
      }
      const feed = yield* Database.load(mailbox.feed);
      const taskSet =
        (yield* Database.query(Filter.type(TaskSet.TaskSet)).run).find((set) => set.name === 'Inbox tasks') ??
        (yield* Database.add(TaskSet.make({ name: 'Inbox tasks' })));

      // Context that spans the whole mailbox, read without a model call: who the user corresponds with, each
      // thread's earlier messages, and which messages already have a summary.
      const correspondents = yield* InboxStage.correspondents(feed, mailbox.name ? [mailbox.name] : []);
      const threadOf = yield* InboxStage.threads(feed);
      const summarized = yield* InboxStage.summarizedMessages(
        mailbox.annotations ? yield* Database.load(mailbox.annotations) : undefined,
      );
      const spaceId = yield* Database.spaceId;
      const rejected: InboxStage.Rejections = {};

      // Only the mail past the routine's Cursor, in feed order, so each message reaches each stage once however often
      // the pipeline runs; a run by hand has no Cursor, reads the whole feed and advances nothing.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const range = position?.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(feed, Query.select(Filter.and(range, Filter.type(Message.Message)))).run;

      yield* Stream.fromIterable(messages).pipe(
        InboxStage.contacts({ correspondents, rejected }),
        InboxStage.summaries({
          prompt: SUMMARY_PROMPT,
          threadOf,
          summarized,
          save: (message, text) =>
            Operation.invoke(AddSummary, { mailbox: Ref.make(mailbox), message: message.id, text }, { spaceId }).pipe(
              Effect.map(({ added }) => added),
            ),
        }),
        InboxStage.tasks({ taskSet }),
        Stream.grouped(PAGE),
        // Advance per page, once the stages have saved the page's work, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: taskSet.name,
          sink: (page) =>
            Effect.gen(function* () {
              if (position) {
                Cursor.advance(position, Feed.getCursor(page[page.length - 1]));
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

      console.log('read', messages.length, 'new messages; senders turned down', JSON.stringify(rejected));
      return { read: messages.length, rejected };
    }),
  ),
);
