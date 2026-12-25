//
// Copyright 2026 DXOS.org
//

const SCOPE = /^@[^/]+\//;
const TITLE_SEPARATOR = ' › ';

const makeKey = (packageName: string, title: string) => `${packageName.replace(SCOPE, '')}#${title}`;

/**
 * What a test's path and an `automated:` entry of a `.mdl` test have in common, which is how the two are matched: the
 * package without its scope, and the full title.
 */
export const automationKey = ([packageName, ...titles]: readonly string[]): string =>
  makeKey(packageName, titles.join(TITLE_SEPARATOR));

/** The key of an entry, `<package>:<file>#<full test title>`; the file is left out, since a test may move. */
export const entryKey = (entry: string): string =>
  makeKey(entry.slice(0, entry.indexOf(':')), entry.slice(entry.indexOf('#') + 1));
