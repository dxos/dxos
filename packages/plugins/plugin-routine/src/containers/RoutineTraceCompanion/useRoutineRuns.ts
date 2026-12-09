//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import { FeedTraceSink } from '@dxos/compute-runtime';
import type * as Routine from '@dxos/compute/Routine';
import * as Trace from '@dxos/compute/Trace';
import { type Database, Filter, Order, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { EID } from '@dxos/keys';

import { type RoutineRun, groupIntoRuns } from './runs.ts';

/** Newest trace messages runs are read from: the feed only grows, and reading all of it stalls the page. */
const TRACE_MESSAGE_WINDOW = 2_000;

/**
 * Returns the routine's most recent execution runs.
 *
 * Reads the newest messages of the per-space trace feed and filters to messages whose
 * `meta.trigger` ref matches one of the routine's triggers.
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

  return useMemo(() => groupIntoRuns(messages, triggerEntityIds), [messages, triggerEntityIds]);
};
