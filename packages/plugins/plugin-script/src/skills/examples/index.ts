//
// Copyright 2026 DXOS.org
//

import COUNT_EMAILS_SOURCE from './count-emails.script.ts?raw';
import FILE_FOLLOW_UPS_SOURCE from './file-follow-ups.script.ts?raw';

/** A module's source without its license header, as a script is written. */
const body = (source: string) => source.replace(/^(\/\/.*\n|\/\*.*\*\/\n)+\n/, '');

/** The sheet {@link COUNT_EMAILS} writes to. */
export const COUNT_EMAILS_SHEET = 'Email counts';

/**
 * A script that reads a feed incrementally, runs it through an email pipeline stage and writes a sheet through its
 * operations: it counts each sender's email into the "Email counts" sheet, adding only the mail that arrived since its
 * last run. The source is a module of this package, so it is type-checked with it; the stories and tests seed it as
 * text, without the file's license header.
 */
export const COUNT_EMAILS = body(COUNT_EMAILS_SOURCE);

/** The task list {@link FILE_FOLLOW_UPS} adds to. */
export const FILE_FOLLOW_UPS_LIST = 'Follow-ups';

/**
 * The shape of a script over a feed, shown to the agent in WriteScript's guidance: it reads from a cursor kept on the
 * object it writes, processes the items with a pipeline, adds to what the object holds and saves the cursor. It files a
 * task for each new message that asks a question, a job unlike any the stories ask for, so the agent learns the shape
 * rather than copying an answer.
 */
export const FILE_FOLLOW_UPS = body(FILE_FOLLOW_UPS_SOURCE);
