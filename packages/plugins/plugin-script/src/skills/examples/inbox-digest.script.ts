//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import AddSummary from 'dxn:org.dxos.operation.inbox.addSummary' with { type: 'dx-operation' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Ref } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';

// The Inbox skill's `summaries` resource holds the prompt the mailbox's own summarizer uses.
const SUMMARY_PROMPT = 'Summarize this email conversation in two sentences: what it is about and where it stands.';

const InboxDigest = Operation.make({
  meta: { key: DXN.make('com.example.operation.inboxDigest'), name: 'Inbox digest' },
  // The routine binds its position Cursor as `cursor`; a run outside a routine has none and reads the whole feed.
  input: Source.Input,
  output: Schema.Struct({
    read: Schema.Number,
    rejected: Schema.Record(Schema.String, Schema.Number),
  }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the stages make these.
  types: [Organization.Organization, Person.Person, Task.Task, TaskSet.TaskSet],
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

      // Per-message work reads only the mail past this pipeline's own position, so each message reaches the model
      // once, however often the pipeline runs.
      const { read } = yield* Source.feed(
        feed,
        { name: 'inbox-digest', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
            InboxStage.contacts({ correspondents, rejected }),
            InboxStage.summaries({
              prompt: SUMMARY_PROMPT,
              threadOf,
              summarized,
              save: (message, text) =>
                Operation.invoke(
                  AddSummary,
                  { mailbox: Ref.make(mailbox), message: message.id, text },
                  { spaceId },
                ).pipe(Effect.map(({ added }) => added)),
            }),
            InboxStage.tasks({ taskSet }),
            Pipeline.run({ name: taskSet.name }),
          ),
      );

      console.log('read', read, 'new messages; senders turned down', JSON.stringify(rejected));
      return { read, rejected };
    }),
  ),
);
