//
// Copyright 2026 DXOS.org
//

import COUNT_COMPANIES_SOURCE from './count-companies.script.ts?raw';
import COUNT_EMAILS_SOURCE from './count-emails.script.ts?raw';
import FILE_FOLLOW_UPS_SOURCE from './file-follow-ups.script.ts?raw';
import SUPPORT_INBOX_SOURCE from './support-inbox.script.ts?raw';

/** A module's source without its license header, as a script is written. */
const body = (source: string) => source.replace(/^(\/\/.*\n|\/\*.*\*\/\n)+\n/, '');

/** The sheet {@link COUNT_EMAILS} writes to. */
export const COUNT_EMAILS_SHEET = 'Email counts';

/**
 * A script that reads a feed, runs it through an email pipeline stage and writes a sheet through its operations: it
 * counts each sender's email into the "Email counts" sheet, replacing the table the last run wrote. The source is a module of this package, so it is type-checked with it; the stories and tests seed it as
 * text, without the file's license header.
 */
export const COUNT_EMAILS = body(COUNT_EMAILS_SOURCE);

/**
 * A pipeline's script, as the Pipeline skill asks for one: named stages over the mailbox, counting the email each
 * company sent into the "Email counts" sheet and leaving out free-mail addresses. Seeded by the stories and tests
 * that show a pipeline with no agent to write it.
 */
export const COUNT_COMPANIES = body(COUNT_COMPANIES_SOURCE);

/** The task list {@link FILE_FOLLOW_UPS} adds to. */
export const FILE_FOLLOW_UPS_LIST = 'Follow-ups';

/**
 * The shape of a script over a feed, shown to the agent in WriteScript's guidance: it reads the feed, processes the
 * items with a pipeline and skips what an earlier run already did. It files a task for each message that asks a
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
