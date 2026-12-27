//
// Copyright 2026 DXOS.org
//

import * as fs from 'node:fs';
import * as path from 'node:path';

import { DevShellError } from '#shell';

/** Whether `target` is `root` or under it; a root of `/` ends in the separator already. */
const contains = (root: string, target: string): boolean =>
  target === root || target.startsWith(root.endsWith(path.sep) ? root : root + path.sep);

/**
 * Resolves a requested working directory against the host's root, refusing anything outside it.
 *
 * This scopes where a script *starts*, not what it can reach: the tool runs bash, so nothing stops a
 * script from walking upwards on its own. What the check does buy is that a caller cannot silently
 * retarget the host at another tree — an attempt is an error rather than a directory substitution,
 * which would otherwise look like a successful run against the wrong files.
 */
export const resolveWithin = (root: string, requested?: string): string => {
  // Real paths on both sides: a symlink inside the root pointing out of it would otherwise pass a
  // plain prefix test.
  const realRoot = fs.realpathSync(path.resolve(root));
  if (requested === undefined || requested === '') {
    return realRoot;
  }

  let real: string;
  try {
    real = fs.realpathSync(path.resolve(realRoot, requested));
  } catch {
    throw new DevShellError({ message: 'cwd does not exist', context: { root, requested } });
  }
  if (!contains(realRoot, real)) {
    throw new DevShellError({ message: 'cwd is outside the configured root', context: { root, requested } });
  }

  return real;
};

/**
 * The root one request is held to: `requested`, the folder a person chose for the session, else the host's own. It is a
 * separate field from the `cwd` a model passes, so a model still cannot retarget the host.
 */
export const resolveRoot = (hostRoot: string, requested?: string): string => {
  if (requested === undefined) {
    return hostRoot;
  }
  if (typeof requested !== 'string' || !path.isAbsolute(requested)) {
    throw new DevShellError({ message: 'the working folder must be an absolute path', context: { requested } });
  }
  if (!fs.statSync(requested, { throwIfNoEntry: false })?.isDirectory()) {
    throw new DevShellError({ message: `the working folder does not exist: ${requested}`, context: { requested } });
  }
  return fs.realpathSync(requested);
};
