//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import { FeedTraceSink } from '@dxos/compute-runtime';
import * as Process from '@dxos/compute/Process';
import type * as Routine from '@dxos/compute/Routine';
import * as Trace from '@dxos/compute/Trace';
import { type Database, Filter, Order, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { EID } from '@dxos/keys';
import { useNow } from '@dxos/react-hooks';

import { type RoutineRun, groupIntoRuns, reconcileRuns } from './runs.ts';

/** Newest trace messages runs are read from: the feed only grows, and reading all of it stalls the page. */
const TRACE_MESSAGE_WINDOW = 2_000;

/** How often a running run is re-checked against the stale tolerance, which is minutes long. */
const STALE_CHECK_INTERVAL_MS = 30_000;

const NO_PIDS: ReadonlySet<string> = new Set();
const atomNoPids = Atom.make((): ReadonlySet<string> => NO_PIDS);

/**
 * Returns the routine's most recent execution runs.
 *
 * Reads the newest messages of the per-space trace feed and filters to messages whose
 * `meta.trigger` ref matches one of the routine's triggers, then joins them with the live process
 * tree so a run whose process died without an end reads as `lost` rather than running forever.
 */
export const useRoutineRuns = (db: Database.Database | undefined, routine: Routine.Routine): RoutineRun[] => {
  const [traceFeed] = useQuery(db, FeedTraceSink.query);

  const messages = useQuery(
    db,
    traceFeed
      ? Query.select(Filter.type(Trace.Message))
          .options({ priority: 'low' })
          .from(traceFeed)
          .orderBy(Order.natural('desc'))
          .limit(TRACE_MESSAGE_WINDOW)
      : Query.select(Filter.nothing()),
  );

  const triggerEntityIds = useMemo<ReadonlySet<string>>(() => {
    const ids = new Set<string>();
    for (const triggerRef of routine.triggers) {
      if (!triggerRef) {
        continue;
      }
      const uri = triggerRef.uri;
      if (!uri) {
        continue;
      }
      const eid = EID.getEntityId(EID.parse(uri));
      if (eid) {
        ids.add(eid);
      }
    }
    return ids;
  }, [routine.triggers.map((triggerRef) => triggerRef?.uri ?? '').join('|')]);

  const runs = useMemo(() => groupIntoRuns(messages, triggerEntityIds), [messages, triggerEntityIds]);
  const livePids = useLivePids();
  // Ticks only while some run claims to be running, since only those can go stale.
  const now = useNow(
    runs.some((run) => run.status === 'pending'),
    STALE_CHECK_INTERVAL_MS,
  );
  return useMemo(() => reconcileRuns(runs, { livePids, now }), [runs, livePids, now]);
};

/** Pids of the processes that have not exited, on any runtime the process manager sees. */
const useLivePids = (): ReadonlySet<string> => {
  // Optional: a host with no process manager (a bare story) has no live processes to join.
  const [manager] = Hooks.useCapabilities(Capabilities.ProcessManager);
  const atom = useMemo(
    () =>
      manager
        ? manager.processTreeAtom.pipe(
            Atom.map(
              (processes): ReadonlySet<string> =>
                new Set(processes.filter((process) => !Process.isExited(process.state)).map((process) => process.pid)),
            ),
            // The tree is rebuilt on every poll; only a change of membership is worth a re-derive.
            Atom.withEquality(sameSet),
          )
        : atomNoPids,
    [manager],
  );
  return useAtomValue(atom);
};

const sameSet = (left: ReadonlySet<string>, right: ReadonlySet<string>): boolean =>
  left.size === right.size && [...left].every((pid) => right.has(pid));
