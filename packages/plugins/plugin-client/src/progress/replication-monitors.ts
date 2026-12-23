//
// Copyright 2026 DXOS.org
//

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { type Database } from '@dxos/echo';
import { type SpaceId } from '@dxos/keys';
import { type EdgeStatus, EdgeStatus_ConnectionState } from '@dxos/protocols/buf/dxos/client/services_pb';

import { createSpaceReplicationProgressKey } from './progress-keys.ts';
import { toSpaceUpdate } from './space-sync-progress.ts';

type Backlog = { name: string | undefined; state: Database.SyncState };

export type ReplicationMonitors = {
  /** Applies a space's latest sync state, opening, advancing or removing its monitor. */
  update(spaceId: SpaceId, name: string | undefined, state: Database.SyncState): void;
  /** Removes a space's monitor and forgets its backlog. */
  remove(spaceId: SpaceId): void;
  /** Hides a space's monitor until its next {@link update}, since a failed read leaves its backlog unknown. */
  markUnknown(spaceId: SpaceId): void;
  /** Hides every monitor while offline, when no backlog can advance, and restores them afterwards. */
  setOnline(online: boolean): void;
  /** Whether a fresh sync state could change what is shown: a monitor is open, or was hidden by a failed read. */
  needsRead(spaceId: SpaceId): boolean;
};

/** Whether spaces can replicate, as far as the EDGE status says; a host with no EDGE connection has none to report. */
export const isReplicationOnline = (status: Pick<EdgeStatus, 'state'> | undefined): boolean =>
  status === undefined || status.state === EdgeStatus_ConnectionState.CONNECTED;

/**
 * One progress monitor per space with a replication backlog, shown only while there is a connection to
 * replicate over.
 */
export const createReplicationMonitors = (
  registry: Pick<AppCapabilities.ProgressRegistry, 'register'>,
): ReplicationMonitors => {
  // `baseline` is the absolute synced count when the monitor opened, so the meter and its ETA count what
  // this run has done rather than everything the space had synced before it.
  const active = new Map<SpaceId, { monitor: AppCapabilities.ProgressMonitor; baseline: number }>();
  const backlogs = new Map<SpaceId, Backlog>();
  const unknown = new Set<SpaceId>();
  // Until told otherwise: a host without an edge connection to report on still replicates between peers.
  let online = true;

  const hide = (spaceId: SpaceId): void => {
    active.get(spaceId)?.monitor.remove();
    active.delete(spaceId);
  };

  const show = (spaceId: SpaceId, { name, state }: Backlog): void => {
    const update = toSpaceUpdate(name, state, active.get(spaceId)?.baseline);
    if (!update) {
      hide(spaceId);
      return;
    }
    let entry = active.get(spaceId);
    if (!entry) {
      const key = createSpaceReplicationProgressKey(spaceId);
      entry = {
        monitor: registry.register(key, { label: update.label, total: update.total }),
        baseline: update.synced,
      };
      active.set(spaceId, entry);
    }
    entry.monitor.set(update.current);
    entry.monitor.total(update.total);
  };

  return {
    update: (spaceId, name, state) => {
      const backlog = { name, state };
      backlogs.set(spaceId, backlog);
      unknown.delete(spaceId);
      if (online) {
        show(spaceId, backlog);
      }
    },
    remove: (spaceId) => {
      backlogs.delete(spaceId);
      unknown.delete(spaceId);
      hide(spaceId);
    },
    markUnknown: (spaceId) => {
      backlogs.delete(spaceId);
      unknown.add(spaceId);
      hide(spaceId);
    },
    setOnline: (next) => {
      if (next === online) {
        return;
      }
      online = next;
      for (const [spaceId, backlog] of backlogs) {
        if (online) {
          show(spaceId, backlog);
        } else {
          hide(spaceId);
        }
      }
    },
    needsRead: (spaceId) => online && (active.has(spaceId) || unknown.has(spaceId)),
  };
};
