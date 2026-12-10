//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import Kanban from 'dxn:org.dxos.type.kanban' with { type: 'dx-type' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Ref } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message, Organization, Person } from '@dxos/types';

const SalesFunnel = Operation.make({
  meta: { key: DXN.make('com.example.operation.salesFunnel'), name: 'Sales funnel' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
    board: Schema.optional(Ref.Ref(Kanban)),
  })),
  output: Schema.Struct({ read: Schema.Number }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the contacts stage makes these.
  types: [Organization.Organization, Person.Person],
});

export default SalesFunnel.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      const board = input.board
        ? yield* Database.load(input.board)
        : (yield* Database.query(Filter.type(Kanban)).run).find((board) => board.name === 'Sales funnel');
      if (mailbox === undefined || board === undefined) {
        return yield* Effect.die(new Error('This pipeline needs a mailbox and a "Sales funnel" board.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // Read once without a model call: who the owner corresponds with, and each organization's mail.
      const correspondents = yield* InboxStage.correspondents(feed, mailbox.name ? [mailbox.name] : []);
      const mailOf = yield* InboxStage.correspondence(feed);

      // Only the mail past this pipeline's own position. A sender's organization comes from their contact, so the
      // contacts stage goes first; each organization's card moves only forward, or to Lost.
      const { read } = yield* Source.feed(
        feed,
        { name: 'sales-funnel', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
            InboxStage.contacts({ correspondents }),
            InboxStage.funnel({ board, mailOf }),
            Pipeline.run({ name: board.name ?? 'Sales funnel' }),
          ),
      );

      console.log('read', read, 'new messages');
      return { read };
    }),
  ),
);
