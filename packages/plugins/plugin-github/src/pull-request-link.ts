//
// Copyright 2026 DXOS.org
//

import { type PullRequestReference, parseGitHubLink } from './github-link.ts';
import type * as PullRequestTarget from './types/PullRequestTarget.ts';

export type PullRequestLink = {
  reference: PullRequestReference;
  target: PullRequestTarget.PullRequestTarget;
};

/** GitHub's pages that show the changes: the classic view, the newer one, and a single commit's. */
const FILES_PAGE = /^\/[^/]+\/[^/]+\/pull\/\d+\/(?:files|changes|commits\/[^/]+)(?:\/|$)/;

/** One commit's changes, whose line numbers are that commit's rather than the pull request's. */
const COMMIT_PAGE = /^\/[^/]+\/[^/]+\/pull\/\d+\/commits\/[^/]+/;

/** `#diff-<sha256 of the path>`, then `L12` or `R12` for a line; a range's end is not used. */
const FILE_ANCHOR = /^#diff-([0-9a-f]{64})(?:([LR])(\d+))?/;

/** The pull request a github.com URL opens, and the file and line in it the URL points at. */
export const parsePullRequestLink = (url: string): PullRequestLink | undefined => {
  const link = parseGitHubLink(url);
  if (link?.kind !== 'pull' || link.number === undefined) {
    return undefined;
  }

  const { pathname, hash } = new URL(url);
  const reference = { owner: link.owner, repo: link.repo, number: link.number };
  const [, fileHash, side, line] = FILE_ANCHOR.exec(hash) ?? [];
  if (!fileHash) {
    return { reference, target: FILES_PAGE.test(pathname) ? { files: true } : {} };
  }
  return {
    reference,
    target: {
      files: true,
      fileHash,
      ...(line &&
        !COMMIT_PAGE.test(pathname) && {
          line: { side: side === 'L' ? ('before' as const) : ('after' as const), line: Number(line) },
        }),
    },
  };
};

/** The path whose SHA-256 is `fileHash`, among a pull request's changed files. */
export const findPathByHash = async (paths: readonly string[], fileHash: string): Promise<string | undefined> => {
  const encoder = new TextEncoder();
  const hashes = await Promise.all(paths.map((path) => crypto.subtle.digest('SHA-256', encoder.encode(path))));
  const index = hashes.findIndex(
    (digest) => Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('') === fileHash,
  );
  return paths[index];
};
