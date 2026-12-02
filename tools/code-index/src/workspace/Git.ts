//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as Effect from 'effect/Effect';
import { execFile } from 'node:child_process';

/**
 * The git and GitHub CLI calls the tree makes. Each answers `undefined` on failure rather than
 * erroring: the tree degrades (no branch name, no pull requests) instead of failing a request.
 */

const run = (command: string, root: string, args: readonly string[]): Effect.Effect<string | undefined> =>
  Effect.callback<string | undefined>((resume) => {
    execFile(command, args, { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      // Logged, since the caller only degrades and would hide why.
      if (error) {
        console.error(`code-index · ${command} ${args.join(' ')} failed: ${stderr.trim() || error.message}`);
      }
      resume(Effect.succeed(error ? undefined : stdout));
    });
  });

/** A git command's output, or `undefined` when it fails. */
export const git = (root: string, args: readonly string[]): Effect.Effect<string | undefined> => run('git', root, args);

/** A GitHub CLI command's output, or `undefined` when it fails or `gh` is not installed. */
export const gh = (root: string, args: readonly string[]): Effect.Effect<string | undefined> => run('gh', root, args);

/** The `owner/name` of the repository's GitHub remote, or `undefined` when it has none or git failed. */
export const githubName = (root: string): Effect.Effect<string | undefined> =>
  git(root, ['remote', 'get-url', 'origin']).pipe(
    Effect.map((stdout) => (stdout ? /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\s*$/.exec(stdout)?.[1] : undefined)),
  );

/** The branch checked out, or the short commit on a detached head. */
export const currentBranch = (root: string): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const branch = (yield* git(root, ['branch', '--show-current']))?.trim();
    return branch || (yield* git(root, ['rev-parse', '--short', 'HEAD']))?.trim() || undefined;
  });

/** The branch changes are measured against by default: the remote's default (`origin/HEAD`), else `origin/main`. */
export const baseBranch = (root: string): Effect.Effect<string> =>
  git(root, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).pipe(
    Effect.map((stdout) => stdout?.trim() || 'origin/main'),
  );
