//
// Copyright 2026 DXOS.org
//

import COUNT_COMPANIES_SOURCE from './count-companies.script.ts?raw';
import COUNT_EMAILS_SOURCE from './count-emails.script.ts?raw';
import DRAFT_REPLIES_SOURCE from './draft-replies.script.ts?raw';
import FILE_FOLLOW_UPS_SOURCE from './file-follow-ups.script.ts?raw';
import INBOX_ASSISTANT_SOURCE from './inbox-assistant.script.ts?raw';
import INBOX_CONTACTS_SOURCE from './inbox-contacts.script.ts?raw';
import INBOX_DIGEST_SOURCE from './inbox-digest.script.ts?raw';
import ORGANIZATION_RESEARCH_SOURCE from './organization-research.script.ts?raw';
import SALES_FUNNEL_SOURCE from './sales-funnel.script.ts?raw';
import SENDER_COUNTS_SOURCE from './sender-counts.script.ts?raw';
import SUMMARIZE_MESSAGES_SOURCE from './summarize-messages.script.ts?raw';
import SUPPORT_INBOX_SOURCE from './support-inbox.script.ts?raw';

/** A module's source without its license header, as a script is written. */
const body = (source: string) => source.replace(/^(\/\/.*\n|\/\*.*\*\/\n)+\n/, '');

/** The sheet {@link COUNT_EMAILS} writes to. */
export const COUNT_EMAILS_SHEET = 'Email counts';

/**
 * An aggregate recount, not a per-message pipeline: it reads the whole feed on every run, runs it through an email
 * pipeline stage and writes a sheet through its operations. It counts each sender's email into the "Email counts" sheet, replacing the table the last run wrote. The source is a module of this package, so it is type-checked with it; the stories and tests seed it as
 * text, without the file's license header.
 */
export const COUNT_EMAILS = body(COUNT_EMAILS_SOURCE);

/**
 * An aggregate recount, as the Pipeline skill allows one to read the whole feed: named stages over the mailbox,
 * counting the email each company sent into the "Email counts" sheet and leaving out free-mail addresses. Seeded by the stories and tests
 * that show a pipeline with no agent to write it.
 */
export const COUNT_COMPANIES = body(COUNT_COMPANIES_SOURCE);

/** The task list {@link FILE_FOLLOW_UPS} adds to. */
export const FILE_FOLLOW_UPS_LIST = 'Follow-ups';

/**
 * The shape of a script over a feed, shown to the agent in WriteScript's guidance: it reads the items past the
 * routine's Cursor, advances it page by page in the sink, processes the items with a pipeline and skips what an earlier run already did. It files a task for each message that asks a
 * question, a job unlike any the stories ask for, so the agent learns the shape
 * rather than copying an answer.
 */
export const FILE_FOLLOW_UPS = body(FILE_FOLLOW_UPS_SOURCE);

/**
 * A support inbox's pipeline built from the stages of `@dxos/pipeline-support`: it reads the mail past its own
 * position in the mailbox's feed, matches each sender to a person and an organization, extracts the questions and
 * requests as facts, and files a task for each. A script imports that package only where the app adds it to the
 * script modules (`ScriptCapabilities.Modules`).
 */
export const SUPPORT_INBOX = body(SUPPORT_INBOX_SOURCE);

/**
 * The pipeline for "extract orgs, contacts, tasks and summaries from my inbox", built from `@dxos/pipeline-email`'s
 * `InboxStage` over the mail past its routine's Cursor: each new message reaches the model at most once
 * per stage, however often the pipeline runs.
 */
export const INBOX_DIGEST = body(INBOX_DIGEST_SOURCE);

//
// The scripts of the mailbox pipeline templates (plugin-inbox and plugin-crm scaffold a routine from each). Each takes
// the mailbox and the object it writes as its input, falling back to the space's own when a test run passes none, and
// reads the mail past its routine's Cursor, which it advances page by page.
//

/** The sheet {@link SENDER_COUNTS} writes when the routine names none. */
export const SENDER_COUNTS_SHEET = 'Sender counts';

/** The board {@link SALES_FUNNEL} and {@link INBOX_ASSISTANT} keep when the routine names none. */
export const SALES_FUNNEL_BOARD = 'Sales funnel';

/** A running count of messages per sender in a sheet, adding only the new mail each run. */
export const SENDER_COUNTS = body(SENDER_COUNTS_SOURCE);

/** Each new sender saved as a contact, and their company as an organization, by `InboxStage.contacts`. */
export const INBOX_CONTACTS = body(INBOX_CONTACTS_SOURCE);

/** A summary of each conversation a new message ends, by `InboxStage.summaries`, filed where the mailbox shows it. */
export const SUMMARIZE_MESSAGES = body(SUMMARIZE_MESSAGES_SOURCE);

/** A reply draft for each new message from a correspondent that waits on the owner, by `InboxStage.drafts`. */
export const DRAFT_REPLIES = body(DRAFT_REPLIES_SOURCE);

/** One research document per sending organization, created once and updated as mail arrives, by `InboxStage.research`. */
export const ORGANIZATION_RESEARCH = body(ORGANIZATION_RESEARCH_SOURCE);

/** One card per sending organization on a sales-funnel board, moved forward as its mail advances, by `InboxStage.funnel`. */
export const SALES_FUNNEL = body(SALES_FUNNEL_SOURCE);

/**
 * The pipeline for "everything my inbox should do": contacts and organizations, summaries, research documents, the
 * sales funnel, reply drafts and the sender counts, built from the same `InboxStage` stages as the scripts above.
 */
export const INBOX_ASSISTANT = body(INBOX_ASSISTANT_SOURCE);

/** The scripts the mailbox pipeline templates scaffold, by name. */
export const TEMPLATE_SCRIPTS = {
  'sender-counts': SENDER_COUNTS,
  'inbox-contacts': INBOX_CONTACTS,
  'summarize-messages': SUMMARIZE_MESSAGES,
  'draft-replies': DRAFT_REPLIES,
  'organization-research': ORGANIZATION_RESEARCH,
  'sales-funnel': SALES_FUNNEL,
  'inbox-assistant': INBOX_ASSISTANT,
};

/** The examples that work per item, and so must read past the routine's Cursor; the others recount an aggregate. */
export const PER_ITEM_EXAMPLES = {
  'file-follow-ups': FILE_FOLLOW_UPS,
  'inbox-digest': INBOX_DIGEST,
  'support-inbox': SUPPORT_INBOX,
  ...TEMPLATE_SCRIPTS,
};
