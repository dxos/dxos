//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { filterReadyFeedItems } from '@dxos/compute-runtime';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, type Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { EID } from '@dxos/keys';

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
  const remote = useRemoteTriggerState(trigger?.remote === true ? routine.triggers.at(0)?.target : undefined);
  const pending = usePendingItems(db, routine, remote);

  // The newest run that has ended: one still running says nothing yet about whether the script works. A run on EDGE
  // that failed before it reported a run of its own (it could not start, say) is known only from EDGE's status.
  const last = runs.find((run) => run.status === 'success' || run.status === 'failure');
  const remoteError = remote?.lastResult && failureMessage(remote.lastResult);
  const state = pipelineState({
    // A script is built once it has source; any other action is built by being set.
    built: script ? (source?.content ?? '').trim().length > 0 : snapshot.spec !== undefined,
    deployed: trigger?.enabled === true,
    lastRun: remoteError
      ? 'failure'
      : last?.status === 'success' || last?.status === 'failure'
        ? last.status
        : undefined,
  });
  const outputs = useMemo(() => committed(runs), [runs]);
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
    error: remoteError ?? last?.error,
    runs: runs.length,
    source: pending?.label,
    sourceIcon: sourceIcon?.icon,
    sourceHue: sourceIcon?.hue,
    onOpenSource: sourceObject ? handleOpenSource : undefined,
    pending: pending?.pending,
    total: pending?.total,
    outputs,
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

const NO_TRIGGER_STATES = Atom.make((): readonly Trigger.State[] => []);

/**
 * A trigger's state on the EDGE dispatcher, which a remote trigger runs on: its position in its feed and its last
 * result. Undefined for no trigger, and until the dispatcher's status is first read.
 */
const useRemoteTriggerState = (trigger: Trigger.Trigger | undefined): Trigger.State | undefined => {
  const spaceId = trigger ? Obj.getDatabase(trigger)?.spaceId : undefined;
  const [manager, setManager] = useState<Trigger.Manager>();
  const resolveManager = Hooks.useSpaceCallback(spaceId, [Trigger.ManagerService], () =>
    Effect.gen(function* () {
      return yield* Trigger.ManagerService;
    }),
  );
  useEffect(() => {
    if (spaceId) {
      resolveManager().then(setManager, () => setManager(undefined));
    }
  }, [resolveManager, spaceId]);
  const states = useAtomValue(manager?.triggers ?? NO_TRIGGER_STATES);
  // The dispatcher names a trigger by a space-relative reference, so it is matched by id.
  return states.find(
    (state) => state.environment === 'edge' && EID.getEntityId(EID.parse(state.trigger.uri)) === trigger?.id,
  );
};

/** What a failed run reports, as one line; undefined for a run that succeeded. */
const failureMessage = (exit: Exit.Exit<unknown>): string | undefined => {
  if (Exit.isSuccess(exit)) {
    return undefined;
  }
  const error = Cause.squash(exit.cause);
  return error instanceof Error ? error.message : String(error);
};

/**
 * How far a feed trigger's cursor is through its feed. Undefined for other triggers. A remote trigger's cursor is the
 * EDGE dispatcher's, which the trigger object does not carry.
 */
const usePendingItems = (
  db: Database.Database,
  routine: Routine.Routine,
  remote: Trigger.State | undefined,
): PendingItems | undefined => {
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
    const position = trigger?.remote === true ? remote?.feedCursor : stored;
    const cursor = position !== undefined && position !== Feed.START ? Feed.Cursor.make(position) : undefined;
    return {
      source: feed ? sourceOf(feed) : undefined,
      label,
      pending: filterReadyFeedItems(items, cursor).length,
      total: filterReadyFeedItems(items, undefined).length,
    };
  }, [spec, label, items, stored, positioned, trigger?.remote, remote?.feedCursor]);
};
