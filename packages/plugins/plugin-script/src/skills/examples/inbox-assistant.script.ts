//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import ResearchOrganization from 'dxn:org.dxos.operation.crm.researchOrganization' with { type: 'dx-operation' };
import AddSummary from 'dxn:org.dxos.operation.inbox.addSummary' with { type: 'dx-operation' };
import DraftEmail from 'dxn:org.dxos.operation.inbox.draftEmail' with { type: 'dx-operation' };
import GetRange from 'dxn:org.dxos.operation.sheet.getRange' with { type: 'dx-operation' };
import SetRange from 'dxn:org.dxos.operation.sheet.setRange' with { type: 'dx-operation' };
import Kanban from 'dxn:org.dxos.type.kanban' with { type: 'dx-type' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import Sheet from 'dxn:org.dxos.type.sheet' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Ref } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message, Organization, Person } from '@dxos/types';

const InboxAssistant = Operation.make({
  meta: { key: DXN.make('com.example.operation.inboxAssistant'), name: 'Inbox assistant' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
    board: Schema.optional(Ref.Ref(Kanban)),
    sheet: Schema.optional(Ref.Ref(Sheet)),
  })),
  output: Schema.Struct({ read: Schema.Number, rejected: Schema.Record(Schema.String, Schema.Number) }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the contacts stage makes these.
  types: [Organization.Organization, Person.Person],
});

export default InboxAssistant.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      const board = input.board
        ? yield* Database.load(input.board)
        : (yield* Database.query(Filter.type(Kanban)).run).find((board) => board.name === 'Sales funnel');
      const sheet = input.sheet
        ? yield* Database.load(input.sheet)
        : (yield* Database.query(Filter.type(Sheet)).run).find((sheet) => sheet.name === 'Sender counts');
      if (mailbox === undefined || board === undefined || sheet === undefined) {
        return yield* Effect.die(
          new Error('This pipeline needs a mailbox, a "Sales funnel" board and a "Sender counts" sheet.'),
        );
      }
      const feed = yield* Database.load(mailbox.feed);
      const spaceId = yield* Database.spaceId;

      // Context that spans the whole mailbox, read once without a model call: the owner and who they correspond with, each
      // thread's earlier messages, each organization's mail, what already has a summary or a reply draft, and the
      // sender counts the last run wrote.
      const me = mailbox.name ? [mailbox.name] : [];
      const correspondents = yield* InboxStage.correspondents(feed, me);
      const owner = yield* InboxStage.ownerAddresses(feed, me);
      const threadOf = yield* InboxStage.threads(feed);
      const mailOf = yield* InboxStage.correspondence(feed);
      const summarized = yield* InboxStage.summarizedMessages(
        mailbox.annotations ? yield* Database.load(mailbox.annotations) : undefined,
      );
      const drafted = yield* InboxStage.draftedMessages();
      const { values } = yield* Operation.invoke(GetRange, { sheet: Ref.make(sheet) }, { spaceId });
      const counts = InboxStage.parseCounts(values);
      const rejected: InboxStage.Rejections = {};

      // Only the mail past this pipeline's own position, so each message reaches each stage once however often the
      // pipeline runs. Contacts go first, since a sender's organization comes from their contact; the counts go
      // last, since they are written once at the end and a run that fails before then is read again.
      const { read } = yield* Source.feed(
        feed,
        { name: 'inbox-assistant', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
            InboxStage.contacts({ correspondents, rejected }),
            InboxStage.messageSummaries({
              summarized: new Set(summarized),
              save: (message, text) =>
                Operation.invoke(
                  AddSummary,
                  { mailbox: Ref.make(mailbox), message: message.id, text },
                  { spaceId },
                ).pipe(Effect.map(({ added }) => added)),
            }),
            InboxStage.research({
              mailOf,
              save: (organization, sections) =>
                Operation.invoke(ResearchOrganization, { subject: Ref.make(organization), sections }, { spaceId }).pipe(
                  Effect.map(({ created }) => created),
                ),
            }),
            InboxStage.funnel({ board, mailOf }),
            InboxStage.drafts({
              threadOf,
              owner,
              drafted,
              save: (message, reply) =>
                Operation.invoke(
                  DraftEmail,
                  { mailbox: Ref.make(mailbox), replyTo: Ref.make(message), to: '', subject: '', body: reply },
                  { spaceId },
                ).pipe(Effect.as(true)),
            }),
            InboxStage.senderCounts({
              counts,
              save: (counts) =>
                Operation.invoke(
                  SetRange,
                  { sheet: Ref.make(sheet), cells: InboxStage.countCells(counts) },
                  { spaceId },
                ),
            }),
            Pipeline.run({ name: 'Inbox assistant' }),
          ),
      );

      console.log('read', read, 'new messages; senders turned down', JSON.stringify(rejected));
      return { read, rejected };
    }),
  ),
);
