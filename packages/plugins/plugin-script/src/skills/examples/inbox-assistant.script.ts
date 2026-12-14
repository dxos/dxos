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
import { Message, Organization, Person } from '@dxos/types';

// Messages per page: the Cursor advances after each one.
const PAGE = 20;

const InboxAssistant = Operation.make({
  meta: { key: DXN.make('com.example.operation.inboxAssistant'), name: 'Inbox assistant' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    cursor: Schema.optional(Ref.Ref(Cursor.Cursor)),
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
    board: Schema.optional(Ref.Ref(Kanban)),
    sheet: Schema.optional(Ref.Ref(Sheet)),
  })),
  output: Schema.Struct({ read: Schema.Number, rejected: Schema.Record(Schema.String, Schema.Number) }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the contacts stage makes these.
  types: [Cursor.Cursor, Organization.Organization, Person.Person],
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
      // thread's earlier messages, each organization's mail, and what already has a summary or a reply draft.
      const me = mailbox.name ? [mailbox.name] : [];
      const correspondents = yield* InboxStage.correspondents(feed, me);
      const owner = yield* InboxStage.ownerAddresses(feed, me);
      const threadOf = yield* InboxStage.threads(feed);
      const mailOf = yield* InboxStage.correspondence(feed);
      const summarized = yield* InboxStage.summarizedMessages(
        mailbox.annotations ? yield* Database.load(mailbox.annotations) : undefined,
      );
      const drafted = yield* InboxStage.draftedMessages();
      const rejected: InboxStage.Rejections = {};

      // Only the mail past the routine's Cursor, in feed order, so each message reaches each stage once however often
      // the pipeline runs; a run by hand has no Cursor, reads the whole feed and advances nothing.
      const position = cursor ? yield* Database.load(cursor) : undefined;
      const range = position?.max ? Filter.feedCursor({ begin: Feed.Cursor.make(position.max) }) : Filter.feedCursor();
      const messages = yield* Feed.query(feed, Query.select(Filter.and(range, Filter.type(Message.Message)))).run;

      // The sender counts the last run wrote; a read from the start counts every message again, so it starts from
      // nothing and replaces the old table.
      const { values } = yield* Operation.invoke(GetRange, { sheet: Ref.make(sheet) }, { spaceId });
      const counts = position?.max ? InboxStage.parseCounts(values) : {};
      const rows = position?.max ? 0 : values.length;

      // Contacts go first, since a sender's organization comes from their contact; the counts go last, so a page's
      // counts are saved only once every other stage has done the page.
      yield* Stream.fromIterable(messages).pipe(
        InboxStage.contacts({ correspondents, rejected }),
        InboxStage.messageSummaries({
          summarized: new Set(summarized),
          save: (message, text) =>
            Operation.invoke(AddSummary, { mailbox: Ref.make(mailbox), message: message.id, text }, { spaceId }).pipe(
              Effect.map(({ added }) => added),
            ),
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
          size: PAGE,
          save: (counts) =>
            Operation.invoke(
              SetRange,
              { sheet: Ref.make(sheet), cells: InboxStage.countCells(counts, { rows }) },
              { spaceId },
            ),
        }),
        Stream.grouped(PAGE),
        // Advance per page, once the stages have saved the page's work, so a failed run keeps the pages it finished.
        Pipeline.run({
          name: 'Inbox assistant',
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
