//
// Copyright 2026 DXOS.org
//

import { GitHubRepoInaccessibleError } from './errors.ts';
import { GitHubApi } from './services/index.ts';

/**
 * The HTTP status behind a failed import, including the one `GitHubRepoInaccessibleError` recorded, where the
 * HTTP failure has already been folded into it and `GitHubApi.responseStatus` no longer sees a response.
 */
export const importFailureStatus = (error: unknown): number | undefined => {
  const status = GitHubApi.responseStatus(error);
  if (status !== undefined || !GitHubRepoInaccessibleError.is(error)) {
    return status;
  }
  return typeof error.context.status === 'number' ? error.context.status : undefined;
};

/**
 * Names the failure the user can act on. A rejected credential and a repository the connection
 * cannot see both read as "not found" from the API, but only the first is fixed by reconnecting —
 * and a space with no connection at all is fixed by making one.
 */
export const importFailureKey = (error: unknown): string => {
  if (!GitHubRepoInaccessibleError.is(error)) {
    return 'import-pull-request-failed.title';
  }
  if (error.context.tokenStatus === 401 || error.context.tokenUnavailable === true) {
    return 'import-pull-request-token-rejected.title';
  }
  return error.context.connected === true
    ? 'import-pull-request-inaccessible.title'
    : 'import-pull-request-not-connected.title';
};
