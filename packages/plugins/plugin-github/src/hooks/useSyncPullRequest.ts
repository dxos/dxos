//
// Copyright 2026 DXOS.org
//

import { useCallback, useEffect } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Obj, Ref } from '@dxos/echo';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { type PullRequest } from '@dxos/types';

import { GitHubOperation } from '#types';

import { canWriteSpace } from '../capabilities/writable.ts';

/** How long a re-sync stands before the pull request is read from GitHub again. */
const SYNC_INTERVAL = 5 * 60_000;

// Keyed by object id: a board of pull request cards would otherwise spend one GitHub request per
// card each time it mounts, and an anonymous caller has only 60 an hour. Entries past the interval
// are pruned on every write, so the map holds only pull requests synced within it.
const lastSynced = new Map<string, number>();

const markSynced = (id: string, now: number) => {
  for (const [key, syncedAt] of lastSynced) {
    if (now - syncedAt >= SYNC_INTERVAL) {
      lastSynced.delete(key);
    }
  }
  lastSynced.set(id, now);
};

/**
 * Refreshes a stored pull request from GitHub when it is shown, since whatever shows it is the moment
 * its fields are worth trusting: a repository sync may be days old, and an import is never re-synced.
 *
 * A pull request held by no database (a link preview) is skipped, as there is nothing to write back to, so
 * is one in a space the user can only read, and one synced within {@link SYNC_INTERVAL}. A failed sync
 * does not count. Returns a sync that runs whatever the interval, for a caller that saw newer data.
 */
export const useSyncPullRequest = (pullRequest: PullRequest.PullRequest): (() => void) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const client = Hooks.useOptionalCapability(ClientCapabilities.Client);
  const readOnly = Hooks.useOptionalCapabilities(AppCapabilities.ReadOnly).length > 0;
  const spaceId = Obj.getDatabase(pullRequest)?.spaceId;
  const sync = useCallback(() => {
    if (!spaceId || !canWriteSpace({ client, readOnly }, spaceId)) {
      return;
    }
    markSynced(pullRequest.id, Date.now());
    void invokePromise(GitHubOperation.SyncPullRequest, { pullRequest: Ref.make(pullRequest) }, { spaceId }).then(
      ({ error }) => {
        if (error) {
          lastSynced.delete(pullRequest.id);
          log.warn('pull request sync failed', { error });
        }
      },
    );
  }, [client, invokePromise, readOnly, pullRequest, spaceId]);

  useEffect(() => {
    if (Date.now() - (lastSynced.get(pullRequest.id) ?? 0) >= SYNC_INTERVAL) {
      sync();
    }
  }, [pullRequest, sync]);
  return sync;
};
