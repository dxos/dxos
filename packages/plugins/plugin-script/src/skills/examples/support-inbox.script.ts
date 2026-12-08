//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { SupportStage } from '@dxos/pipeline-support';
import { Message, TaskSet } from '@dxos/types';

const SupportInbox = Operation.make({
  meta: { key: DXN.make('com.example.operation.supportInbox'), name: 'Support inbox' },
  input: Schema.Struct({}),
  output: Schema.Void,
  services: [Database.Service, SupportStage.Memory],
});

export default SupportInbox.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const [mailbox] = yield* Database.query(Filter.type(Mailbox)).run;
      const [taskSet] = yield* Database.query(Filter.type(TaskSet.TaskSet)).run;
      if (mailbox === undefined || taskSet === undefined) {
        return yield* Effect.die(new Error('This space needs a mailbox and a task list.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // Reads the mail past this pipeline's own position in the feed, and moves the position once the run succeeds.
      yield* Source.feed(feed, { name: 'support-inbox', filter: Filter.type(Message.Message) }, (messages) =>
        messages.pipe(
          SupportStage.ingest(),
          SupportStage.entities(),
          SupportStage.facts(),
          SupportStage.triage({ taskSet }),
          Pipeline.run({ name: taskSet.name, sink: () => Effect.void }),
        ),
      );
    }),
  ),
);
