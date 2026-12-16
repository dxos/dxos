//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { Database, Ref } from '@dxos/echo';
import { InboxStage } from '@dxos/pipeline-email';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Kanban from '@dxos/plugin-kanban/Kanban';
import type * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';
import * as Sheet from '@dxos/plugin-sheet/Sheet';

import {
  DRAFT_REPLIES,
  INBOX_ASSISTANT,
  INBOX_CONTACTS,
  ORGANIZATION_RESEARCH,
  SALES_FUNNEL,
  SALES_FUNNEL_BOARD,
  SENDER_COUNTS,
  SENDER_COUNTS_SHEET,
  SUMMARIZE_MESSAGES,
} from '../skills/examples/index.ts';
import { makeMailboxPipeline } from './mailbox-pipeline.ts';

export * from './mailbox-pipeline.ts';

const MailboxRef = Ref.Ref(Mailbox.Mailbox).annotate({ title: 'Mailbox' });
const SheetRef = Ref.Ref(Sheet.Sheet).annotate({
  title: 'Sheet',
  description: `Where the counts go; a new "${SENDER_COUNTS_SHEET}" sheet when none is chosen.`,
});
const BoardRef = Ref.Ref(Kanban.Kanban).annotate({
  title: 'Board',
  description: `The sales funnel; a new "${SALES_FUNNEL_BOARD}" board when none is chosen.`,
});

/** The chosen sheet, or a new one the create flow saves with the routine. */
const sheetInput = (input: Record<string, unknown>) =>
  Effect.gen(function* () {
    const sheet = Ref.isRef(input.sheet)
      ? yield* Database.resolve(input.sheet, Sheet.Sheet)
      : Sheet.make({ name: SENDER_COUNTS_SHEET });
    return { sheet: Ref.make(sheet) };
  });

/** The chosen board, or a new board with a column per funnel stage that the create flow saves with the routine. */
const boardInput = (input: Record<string, unknown>) =>
  Effect.gen(function* () {
    const board = Ref.isRef(input.board)
      ? yield* Database.resolve(input.board, Kanban.Kanban)
      : Kanban.makeItems({
          name: SALES_FUNNEL_BOARD,
          // An items board keeps its cards in the arrangement, so no field decides the column.
          pivotField: '',
          arrangement: {
            order: [...InboxStage.FUNNEL_STAGES],
            columns: Object.fromEntries(InboxStage.FUNNEL_STAGES.map((stage) => [stage, { ids: [] }])),
          },
        });
    return { board: Ref.make(board) };
  });

/** The simplest pipeline: how many messages each sender sent, kept up to date in a sheet. */
export const senderCounts = makeMailboxPipeline({
  id: 'org.dxos.routine.senderCounts',
  label: 'Sender counts',
  icon: 'ph--table--regular',
  description: 'Counts the messages each sender sent and keeps the totals in a sheet. No model is called.',
  source: SENDER_COUNTS,
  inputSchema: Schema.Struct({ mailbox: MailboxRef, sheet: Schema.optional(SheetRef) }),
  input: sheetInput,
});

/** Saves each sender the owner corresponds with as a contact, with their organization. */
export const inboxContacts = makeMailboxPipeline({
  id: 'org.dxos.routine.inboxContacts',
  label: 'Contacts from mail',
  icon: 'ph--address-book--regular',
  description:
    'Saves each new sender you correspond with as a contact, with their organization. ' +
    'Strangers, no-reply and list mail are skipped.',
  source: INBOX_CONTACTS,
});

/** Summarizes every message on its own, where the mailbox shows a message's summary. */
export const summarizeMessages = makeMailboxPipeline({
  id: 'org.dxos.routine.summarizeMessages',
  label: 'Summarize every message',
  icon: 'ph--text-align-left--regular',
  description:
    'Writes a short summary of every new message, whoever sent it, and shows it on the message. ' +
    'Each message is summarized once.',
  source: SUMMARIZE_MESSAGES,
});

/** Drafts a reply to each message a person would reply to, where the mailbox shows drafts. */
export const draftReplies = makeMailboxPipeline({
  id: 'org.dxos.routine.draftReplies',
  label: 'Draft replies',
  icon: 'ph--pencil-simple-line--regular',
  description:
    'Drafts a reply to each new message a person would reply to. ' +
    'Skips no-reply, automated, bulk and list mail, your own sent mail, and mail you already answered. ' +
    'One draft per message; nothing is sent.',
  source: DRAFT_REPLIES,
});

/** Keeps one research document per organization the owner corresponds with. */
export const organizationResearch = makeMailboxPipeline({
  id: 'org.dxos.routine.organizationResearch',
  label: 'Organization research',
  icon: 'ph--buildings--regular',
  description:
    'Keeps one research document per organization you correspond with, rewritten when new mail arrives from it. ' +
    'Saves the senders as contacts first.',
  source: ORGANIZATION_RESEARCH,
});

/** Places each organization the owner corresponds with on a sales-funnel board. */
export const salesFunnel = makeMailboxPipeline({
  id: 'org.dxos.routine.salesFunnel',
  label: 'Sales funnel',
  icon: 'ph--funnel--regular',
  description:
    'Places each organization you correspond with on a board with the columns Lead, Contacted, Qualified, Proposal, ' +
    'Won and Lost. A card only moves forward, or to Lost when the mail says the deal is lost.',
  source: SALES_FUNNEL,
  inputSchema: Schema.Struct({ mailbox: MailboxRef, board: Schema.optional(BoardRef) }),
  input: boardInput,
});

/** Every stage at once: contacts, summaries, research, the funnel, reply drafts and sender counts. */
export const inboxAssistant = makeMailboxPipeline({
  id: 'org.dxos.routine.inboxAssistant',
  label: 'Inbox assistant',
  icon: 'ph--sparkle--regular',
  description:
    'For each new message: saves the sender as a contact, summarizes the message, updates the research document ' +
    'and the sales-funnel card of their organization, drafts a reply when a person would reply (no-reply, ' +
    'automated, bulk and list mail and your own mail are skipped), and adds it to the sender counts.',
  source: INBOX_ASSISTANT,
  inputSchema: Schema.Struct({
    mailbox: MailboxRef,
    board: Schema.optional(BoardRef),
    sheet: Schema.optional(SheetRef),
  }),
  input: (input) =>
    Effect.gen(function* () {
      return { ...(yield* boardInput(input)), ...(yield* sheetInput(input)) };
    }),
});

/** The mailbox pipeline templates, simplest first. */
export const MAILBOX_PIPELINE_TEMPLATES: readonly RoutineCapabilities.Template[] = [
  senderCounts,
  inboxContacts,
  summarizeMessages,
  draftReplies,
  organizationResearch,
  salesFunnel,
  inboxAssistant,
];
