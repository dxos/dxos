//
// Copyright 2026 DXOS.org
//

import SOURCE from './count-emails.script.ts?raw';

/** The sheet {@link COUNT_EMAILS} writes to. */
export const COUNT_EMAILS_SHEET = 'Email counts';

/**
 * A script that reads a feed incrementally, runs it through an email pipeline stage and writes a sheet through its
 * operations: it counts each sender's email into the "Email counts" sheet, adding only the mail that arrived since its
 * last run. The source is a module of this package, so it is type-checked with it; the stories and tests seed it as
 * text, without the file's license header.
 */
export const COUNT_EMAILS = SOURCE.replace(/^(\/\/.*\n|\/\*.*\*\/\n)+\n/, '');
