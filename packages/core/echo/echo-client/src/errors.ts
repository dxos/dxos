//
// Copyright 2026 DXOS.org
//

import { BaseError, type BaseErrorOptions } from '@dxos/errors';

/** ECHO client operation failed. The underlying failure, where there is one, is the `cause`. */
export class EchoClientError extends BaseError.extend('EchoClientError', 'ECHO client operation failed.') {}

/**
 * The host reported that it cannot produce a document: it holds no bytes for the id and has no
 * source to fetch them from. Distinct from a slow load — nothing is in flight, so waiting longer
 * cannot help.
 */
export class DocumentUnavailableError extends BaseError.extend(
  'DocumentUnavailableError',
  'Document is not available on this data plane.',
) {
  constructor(context: { documentId: string }, options?: BaseErrorOptions) {
    super({ context, ...options });
  }
}

/**
 * `Context` attribute naming why a client is closing, read from the context passed to `close()` and carried as the
 * `closeReason` of every later {@link RepoClosedError}.
 */
export const CLOSE_REASON_ATTRIBUTE = 'echo-client.closeReason';

/**
 * The repo proxy is no longer able to reach the host: the client is closing or has closed, so the
 * document can never be produced. Expected during teardown — work started while the proxy was open
 * routinely lands after it, and callers that can abandon quietly should.
 *
 * `closeReason` and the `cause` say what stopped the proxy: a close (the cause's stack is the call site) or the
 * error that put it in its error state.
 */
export class RepoClosedError extends BaseError.extend(
  'RepoClosedError',
  'Repo proxy is closed; the client is going away.',
) {
  constructor(context: { spaceId: string; documentId?: string; closeReason?: string }, options?: BaseErrorOptions) {
    super({ context, ...options });
  }
}

/**
 * A write would move a feed object to a different branch, or fork from an object already written. A feed
 * accepts an update of an object only on the branch of the object; a change on another branch is a fork (F-1.3).
 */
export class FeedBranchMismatchError extends BaseError.extend(
  'FeedBranchMismatchError',
  'A feed object can be updated only on its own branch.',
) {
  constructor(
    context: {
      objectId: string;
      branch: string | undefined;
      requestedBranch: string | undefined;
    },
    options?: BaseErrorOptions,
  ) {
    super({ context, ...options });
  }
}

/**
 * A write of a feed item took a path that cannot store it: a change made on a client with no feed service, or a
 * `db.remove` of an item only its feed can remove. The message names the path that does store it.
 */
export class FeedItemWriteError extends BaseError.extend(
  'FeedItemWriteError',
  'Feed item cannot be written this way.',
) {
  constructor(context: { objectId: string }, options?: BaseErrorOptions) {
    super({ context, ...options });
  }
}
