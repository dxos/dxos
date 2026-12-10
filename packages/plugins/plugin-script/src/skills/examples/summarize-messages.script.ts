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
import { Message } from '@dxos/types';

const SummarizeMessages = Operation.make({
  meta: { key: DXN.make('com.example.operation.summarizeMessages'), name: 'Summarize every message' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
  })),
  output: Schema.Struct({ read: Schema.Number }),
  services: [Database.Service, AiService.AiService],
});

export default SummarizeMessages.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      if (mailbox === undefined) {
        return yield* Effect.die(new Error('This pipeline needs a mailbox.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // The messages already summarized, read once without a model call.
      const summarized = yield* InboxStage.summarizedMessages(
        mailbox.annotations ? yield* Database.load(mailbox.annotations) : undefined,
      );
      const spaceId = yield* Database.spaceId;

      // Only the mail past this pipeline's own position; every new message, whoever sent it, gets a summary of its
      // own, filed where the mailbox shows it.
      const { read } = yield* Source.feed(
        feed,
        { name: 'summarize-messages', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
            InboxStage.messageSummaries({
              summarized: new Set(summarized),
              save: (message, text) =>
                Operation.invoke(
                  AddSummary,
                  { mailbox: Ref.make(mailbox), message: message.id, text },
                  { spaceId },
                ).pipe(Effect.map(({ added }) => added)),
            }),
            Pipeline.run({ name: 'Summarize every message' }),
          ),
      );

      console.log('read', read, 'new messages');
      return { read };
    }),
  ),
);
