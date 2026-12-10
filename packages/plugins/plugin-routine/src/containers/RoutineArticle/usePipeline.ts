//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { filterReadyFeedItems } from '@dxos/compute-runtime';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { Annotation, type Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';

import { type PipelineView } from '#components';

import { pipelineState } from '../../util/index.ts';
import { type RoutineRun } from '../RoutineTraceCompanion/runs.ts';
import { useRoutineRuns } from '../RoutineTraceCompanion/useRoutineRuns.ts';

/** A pipeline's state, derived from its action, its trigger and its runs in the trace feed. */
export const usePipeline = (db: Database.Database, routine: Routine.Routine): PipelineView => {
  // Subscribed so a change of action or trigger re-derives the state.
  const [snapshot] = useObject(routine);
  // MVP enforces at most one trigger, so it alone says whether the routine is deployed.
  const [trigger] = useObject(routine.triggers.at(0));
  const [runnable] = useObject(Routine.runnableRef(routine));
  const script = Obj.instanceOf(Script.Script, runnable) ? runnable : undefined;
  const [source] = useObject(script?.source);
  const runs = useRoutineRuns(db, routine);
  const pending = usePendingItems(db, routine);

  // The newest run that has ended: one still running says nothing yet about whether the script works.
  const last = runs.find((run) => run.status === 'success' || run.status === 'failure');
  const state = pipelineState({
    // A script is built once it has source; any other action is built by being set.
    built: script ? (source?.content ?? '').trim().length > 0 : snapshot.spec !== undefined,
    deployed: trigger?.enabled === true,
    lastRun: last?.status === 'success' || last?.status === 'failure' ? last.status : undefined,
  });
  const outputs = useMemo(() => committed(runs), [runs]);
  // Newest run first, and within a run the item that arrived last first, so the newest item is on top.
  const items = useMemo(() => runs.flatMap((run) => (run.items ?? []).toReversed()), [runs]);
  // A run that reported no stages (it had no items, or failed before its first) leaves the last chain standing.
  const staged = runs.find((run) => run.stages !== undefined);

  const { invokePromise } = Hooks.useOperationInvoker();
  const sourceObject = pending?.source;
  const sourceIcon = sourceObject ? Obj.getIcon(sourceObject) : undefined;
  const handleOpenSource = useCallback(() => {
    if (sourceObject) {
      void invokePromise(LayoutOperation.Open, { subject: [GraphPath.getObjectPathFromObject(sourceObject)] });
    }
  }, [invokePromise, sourceObject]);

  return {
    state,
    stages: last?.stages ?? staged?.stages,
    error: last?.error,
    runs: runs.length,
    source: pending?.label,
    sourceIcon: sourceIcon?.icon,
    sourceHue: sourceIcon?.hue,
    onOpenSource: sourceObject ? handleOpenSource : undefined,
    pending: pending?.pending,
    total: pending?.total,
    outputs,
    ...(items.length > 0 ? { items } : {}),
  };
};

/** What the runs' sinks committed, all runs together; undefined when no run drained a pipeline to a sink. */
const committed = (runs: readonly RoutineRun[]): number | undefined => {
  const sinks = runs.flatMap((run) => run.stages ?? []).filter((stage) => stage.kind === 'sink');
  return sinks.length > 0 ? sinks.reduce((total, stage) => total + stage.out, 0) : undefined;
};

/** What the user knows a feed as: the object that holds it (a mailbox), else the feed itself. */
const sourceOf = (feed: Feed.Feed): Obj.Unknown => Obj.getParent(feed) ?? feed;

/** A feed's name, or that of the object that holds it, since a mailbox's feed carries no name of its own. */
const sourceLabel = (feed: Feed.Feed): string | undefined => Obj.getLabel(feed) ?? Obj.getLabel(sourceOf(feed));

const NO_FEED = Query.select(Filter.nothing());

/** A feed trigger's items, and those past its cursor that a deployed pipeline has yet to process. */
type PendingItems = {
  readonly pending: number;
  readonly total: number;
  readonly label?: string;
  /** The object to show and open as the pipeline's source. */
  readonly source?: Obj.Unknown;
};

/** How far a feed trigger's cursor is through its feed. Undefined for other triggers. */
const usePendingItems = (db: Database.Database, routine: Routine.Routine): PendingItems | undefined => {
  const [trigger] = useObject(routine.triggers.at(0));
  const spec = trigger?.spec?.kind === 'feed' ? trigger.spec : undefined;
  // Subscribed so the feed's arrival re-renders; the query needs the live object rather than its snapshot.
  useObject(spec?.feed);
  const feed = spec?.feed?.target;
  const items = useQuery(db, feed ? Query.select(Filter.everything()).from(feed) : NO_FEED);
  // The cursor is an annotation, which an object's snapshot does not carry, so it is read on each change.
  const target = routine.triggers.at(0)?.target;
  const stored = useSyncExternalStore(
    useCallback((onChange: () => void) => (target ? Obj.subscribe(target, onChange) : () => {}), [target]),
    () => (target ? Annotation.get(target, Feed.CursorAnnotation).pipe(Option.getOrUndefined) : undefined),
  );
  const label = feed ? sourceLabel(feed) : undefined;
  // A new item gets its place in the feed by a change of the item itself, which the query does not report.
  const positioned = useSyncExternalStore(
    useCallback(
      (onChange: () => void) => {
        const unsubscribes = items
          .filter((item) => Feed.getCursor(item) === undefined)
          .map((item) => Obj.subscribe(item, onChange));
        return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
      },
      [items],
    ),
    () => items.filter((item) => Feed.getCursor(item) !== undefined).length,
  );
  return useMemo(() => {
    if (!spec) {
      return undefined;
    }
    const cursor = stored !== undefined && stored !== Feed.START ? Feed.Cursor.make(stored) : undefined;
    return {
      source: feed ? sourceOf(feed) : undefined,
      label,
      pending: filterReadyFeedItems(items, cursor).length,
      total: filterReadyFeedItems(items, undefined).length,
    };
  }, [spec, label, items, stored, positioned]);
};
