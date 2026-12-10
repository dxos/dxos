//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Query } from '@dxos/echo';
import { MemoryService } from '@dxos/echo-memory';
import { Pipeline, Source } from '@dxos/pipeline';
import { SupportStage } from '@dxos/pipeline-support';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';

const SupportInbox = Operation.make({
  meta: { key: DXN.make('com.example.operation.supportInbox'), name: 'Support inbox' },
  // The routine binds its position Cursor as `cursor`; a test run has none and reads the whole feed.
  input: Source.Input,
  output: Schema.Void,
  services: [Database.Service, MemoryService.MemoryService],
  // The stages make senders, organizations and tasks; a deployed function's database knows only the types it declares.
  types: [Organization.Organization, Person.Person, Task.Task],
});

export default SupportInbox.pipe(
  Operation.withHandler(({ cursor }) =>
    Effect.gen(function* () {
      const taskSet = yield* Database.query(Filter.type(TaskSet.TaskSet)).first.pipe(Effect.flatMap(Effect.fromOption));

      // Reads the mail past this pipeline's own position in the feed, and moves the position once the run succeeds.
      yield* Source.feed(
        Query.type(Mailbox).reference('feed'),
        { name: 'support-inbox', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
            SupportStage.ingest(),
            SupportStage.entities(),
            SupportStage.facts(),
            SupportStage.triage({ taskSet }),
            Pipeline.run({ name: taskSet.name }),
          ),
      );
    }),
  ),
);
