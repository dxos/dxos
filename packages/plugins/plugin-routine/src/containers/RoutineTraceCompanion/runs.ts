//
// Copyright 2026 DXOS.org
//

import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Feed, type Obj, type Ref } from '@dxos/echo';
import { EID } from '@dxos/keys';

/**
 * Where a run stands. `lost` is a run that never recorded an end, has no live process, and has been silent for
 * longer than the routine's runs take (see {@link reconcileRuns}).
 */
export type RunStatus = 'success' | 'failure' | 'incomplete' | 'pending' | 'lost';

export type RunEvent = {
  type: string;
  timestamp: number;
  data: unknown;
  /** Process id that emitted this event; present when a run spawns child processes. */
  pid?: string;
  /** Human-readable process name, if provided by the runtime. */
  processName?: string;
};

/** One pipeline stage of a run: the items that reached it and the items it passed on. */
export type RunStage = {
  readonly id: string;
  readonly kind: string;
  readonly in: number;
  readonly out: number;
  /** The artifacts the stage said it created; absent when it created none. */
  readonly created?: number;
};

/** How far a run moved a Cursor: where it stood as the run began and as it ended. */
export type RunSource = {
  /** The Cursor's id. */
  readonly cursor: string;
  readonly from: string;
  readonly to: string;
};

/** Where one item stands in one stage of a run. */
export type RunItemStage = {
  readonly id: string;
  readonly status: 'working' | 'success' | 'failed';
  /** What the stage did, or why it failed. */
  readonly detail?: string;
};

/** One item of a run and the stages it has reached, in the order it reached them. */
export type RunItem = {
  readonly id: string;
  readonly title?: string;
  readonly stages: readonly RunItemStage[];
};

export type RoutineRun = {
  /**
   * The run's id: the pid of its first invocation, shared by its `Operation.runAgain()` continuations and by the
   * batches of a feed trigger's catch-up.
   */
  pid: string;
  startedAt: number;
  duration: number;
  status: RunStatus;
  /** All trace events for this run, sorted chronologically. */
  events: RunEvent[];
  /** Ref to the conversation (chat feed) created for this run, if any. */
  conversation?: Ref.Ref<Obj.Unknown>;
  /** The stages of the pipelines the run ran, in order; absent for a run that ran none. */
  stages?: readonly RunStage[];
  /** The items the run's stages reported on, in the order they arrived; absent for a run that reported none. */
  items?: readonly RunItem[];
  /** How far the run moved each Cursor its invocations read; absent for a run whose host reported none. */
  sources?: readonly RunSource[];
  /** Why the run failed, when it did. */
  error?: string;
};

/**
 * Groups trace messages into per-run summaries.
 *
 * Only root processes (those whose `meta.parentPid` is absent) are considered
 * run entry points. Child processes contribute their events to the run duration
 * and outcome but do not create separate run entries. A root process that continues
 * a run after `Operation.runAgain()`, or that runs a later batch of a feed trigger's
 * catch-up, carries `meta.runId`, and joins that run as one of its invocations instead
 * of starting its own.
 *
 * The triggerIds set identifies which messages belong to this routine.
 */
export const groupIntoRuns = (
  messages: readonly Trace.Message[],
  triggerEntityIds: ReadonlySet<string>,
): RoutineRun[] => {
  // Filter to messages whose trigger ref matches one of the routine's triggers.
  const relevant = messages.filter((msg) => {
    if (!msg.meta.trigger) {
      return false;
    }
    const eid = EID.getEntityId(EID.parse(msg.meta.trigger.uri));
    return eid !== undefined && triggerEntityIds.has(eid);
  });

  if (relevant.length === 0) {
    return [];
  }

  // Collect all pids, their parent relationships, and the run each continuation belongs to.
  const pidToParent = new Map<string, string>();
  const pidToRun = new Map<string, string>();
  for (const msg of relevant) {
    if (msg.meta.pid) {
      if (msg.meta.parentPid) {
        pidToParent.set(msg.meta.pid, msg.meta.parentPid);
      }
      if (msg.meta.runId) {
        pidToRun.set(msg.meta.pid, msg.meta.runId);
      }
    }
  }

  // Find the root pid for a given pid (walk up the parent chain).
  const getRootPid = (pid: string): string => {
    let current = pid;
    const visited = new Set<string>();
    while (!visited.has(current)) {
      visited.add(current);
      const parent = pidToParent.get(current);
      if (!parent) {
        return current;
      }
      current = parent;
    }
    // Cycle detected; return a stable fallback key.
    return current;
  };

  // Group messages by run: the root pid, or the run a continuation's root carries.
  const byRoot = new Map<string, Trace.Message[]>();
  for (const msg of relevant) {
    if (!msg.meta.pid) {
      continue;
    }
    const rootPid = getRootPid(msg.meta.pid);
    const runId = pidToRun.get(rootPid) ?? rootPid;
    const group = byRoot.get(runId) ?? [];
    group.push(msg);
    byRoot.set(runId, group);
  }

  const runs: RoutineRun[] = [];
  for (const [pid, msgs] of byRoot) {
    const allEvents = msgs.flatMap((msg) => msg.events.map((evt) => ({ ...evt, meta: msg.meta })));
    allEvents.sort((left, right) => left.timestamp - right.timestamp);

    const isRoot = (candidate: string | undefined): candidate is string =>
      candidate !== undefined && !pidToParent.has(candidate);
    // The invocation that started last. A run-again ending from any earlier one only handed the run
    // to the next invocation, so it says nothing about where the run stands now.
    const latestInvocation = allEvents.findLast(
      (evt) => Trace.isOfType(Trace.OperationStart, evt) && isRoot(evt.meta.pid),
    )?.meta.pid;

    const startedAt = allEvents[0]?.timestamp ?? 0;
    const lastTimestamp = allEvents.at(-1)?.timestamp ?? startedAt;
    const duration = lastTimestamp - startedAt;

    // Determine status from OperationEnd events. Precedence: failure beats incomplete beats success.
    // An end that says another invocation continues the run (`continues`: a run-again request, or a catch-up batch
    // with more of the feed behind it) leaves the run `incomplete` while it is the latest. Ends written before
    // `continues` existed say run-again by error code, or by the legacy message before `errorCode` existed.
    const isRunAgain = (data: { errorCode?: string; error?: string }): boolean =>
      data.errorCode === Process.RUN_AGAIN_ERROR_CODE ||
      (data.errorCode === undefined && data.error === Process.RUN_AGAIN_MESSAGE);
    // The invocations that asked to run again, and those that have not ended: a catch-up runs several at once.
    const handedOn = new Set<string>();
    const open = new Set<string>();
    for (const evt of allEvents) {
      if (Trace.isOfType(Trace.OperationStart, evt) && isRoot(evt.meta.pid)) {
        open.add(evt.meta.pid);
      } else if (Trace.isOfType(Trace.OperationEnd, evt) && isRoot(evt.meta.pid)) {
        open.delete(evt.meta.pid);
        if (evt.data.outcome === 'failure' && isRunAgain(evt.data)) {
          handedOn.add(evt.meta.pid);
        }
      }
    }
    let status: RunStatus = 'pending';
    for (const evt of allEvents) {
      if (Trace.isOfType(Trace.OperationEnd, evt)) {
        if (evt.data.continues === true || (evt.data.outcome === 'failure' && isRunAgain(evt.data))) {
          if (evt.meta.pid === latestInvocation || latestInvocation === undefined) {
            status = 'incomplete';
          }
          continue;
        }
        if (evt.data.outcome === 'failure') {
          status = 'failure';
          break;
        }
        if (status !== 'incomplete') {
          status = 'success';
        }
      }
    }
    // An invocation that ended says nothing about one beside it that is still running, whether it ended the run or
    // said the run continues.
    if ((status === 'success' || status === 'incomplete') && open.size > 0) {
      status = 'pending';
    }

    // Grab the conversation ref from any message in this run that has one.
    const conversation = msgs.find((msg) => msg.meta.conversation)?.meta.conversation;

    const events: RunEvent[] = allEvents.map((evt) => ({
      type: evt.type,
      timestamp: evt.timestamp,
      data: evt.data,
      ...(evt.meta.pid && { pid: evt.meta.pid }),
      ...(evt.meta.processName && { processName: evt.meta.processName }),
    }));

    // Each invocation reports its own stages and items: a catch-up's batches each report a batch, so the run sums
    // them. An invocation that ran again handed its input on to the next, which reports it again, so it counts only
    // while it is the latest; a run-again chain thus shows its latest invocation, as it always has.
    const counts = (pid: string | undefined): boolean => {
      if (!pid) {
        return false;
      }
      const root = getRootPid(pid);
      return root === latestInvocation || !handedOn.has(root);
    };
    const stages = sumStages(
      allEvents.flatMap((evt) => (Trace.isOfType(Trace.PipelineStage, evt) && counts(evt.meta.pid) ? [evt.data] : [])),
    );
    const items = itemsOf(
      allEvents.flatMap((evt) => (Trace.isOfType(Trace.PipelineItem, evt) && counts(evt.meta.pid) ? [evt.data] : [])),
    );
    const sources = allEvents.flatMap((evt) => (Trace.isOfType(Trace.PipelineSource, evt) ? [evt.data] : []));
    const error =
      status === 'failure'
        ? allEvents.flatMap((evt) =>
            Trace.isOfType(Trace.OperationEnd, evt) &&
            evt.data.outcome === 'failure' &&
            evt.data.error &&
            !isRunAgain(evt.data)
              ? [evt.data.error]
              : [],
          )[0]
        : undefined;

    runs.push({
      pid,
      startedAt,
      duration,
      status,
      events,
      conversation,
      ...(stages.length > 0 ? { stages } : {}),
      ...(items.length > 0 ? { items } : {}),
      ...(sources.length > 0 ? { sources } : {}),
      ...(error !== undefined ? { error } : {}),
    });
  }

  // Newest first.
  runs.sort((left, right) => right.startedAt - left.startedAt);
  return runs;
};

/**
 * The runs since the latest pass over the whole feed began, newest first: the newest run whose Cursor started at
 * `Feed.START` (a first run, or the first after a reset) and every run after it. Each Cursor has its own such run, and
 * the window starts at the oldest of them, since a stage's counts do not say which Cursor's pipeline reported them; a
 * routine has one Cursor. Undefined when no run says where its Cursor started, as for runs from before hosts wrote it.
 */
export const sinceReplay = (runs: readonly RoutineRun[]): readonly RoutineRun[] | undefined => {
  const anchors = new Map<string, number>();
  runs.forEach((run, index) => {
    for (const { cursor, from } of run.sources ?? []) {
      if (from === Feed.START && !anchors.has(cursor)) {
        anchors.set(cursor, index);
      }
    }
  });
  return anchors.size === 0 ? undefined : runs.slice(0, Math.max(...anchors.values()) + 1);
};

/**
 * The stages a pipeline's counts show: summed since its latest pass over the feed (see {@link sinceReplay}), else the
 * newest ended run's. A pass none of whose runs reached a stage shows the chain the pipeline last ran, at zero, never
 * counts from before the pass.
 */
export const pipelineStages = (runs: readonly RoutineRun[]): readonly RunStage[] | undefined => {
  // A run that reported no stages (it had no items, or failed before its first) leaves the last chain standing.
  const staged = runs.find((run) => run.stages !== undefined)?.stages;
  const window = sinceReplay(runs);
  if (window === undefined) {
    const last = runs.find((run) => run.status === 'success' || run.status === 'failure');
    return last?.stages ?? staged;
  }
  const summed = sumStages(window.flatMap((run) => run.stages ?? []));
  return summed.length > 0 ? summed : staged?.map(({ id, kind }) => ({ id, kind, in: 0, out: 0 }));
};

/**
 * Adds up the reports of each stage, by id: one per invocation that ran it, or one per run. Stages end in no fixed
 * order, so a report that says how many stages follow it is ordered by that; others keep the order they came in.
 */
export const sumStages = (reported: readonly (RunStage & { readonly downstream?: number })[]): RunStage[] => {
  const byId = new Map<string, RunStage & { readonly downstream?: number }>();
  for (const stage of reported) {
    const sum = byId.get(stage.id);
    byId.set(
      stage.id,
      sum === undefined
        ? stage
        : {
            ...sum,
            in: sum.in + stage.in,
            out: sum.out + stage.out,
            ...(sum.created !== undefined || stage.created !== undefined
              ? { created: (sum.created ?? 0) + (stage.created ?? 0) }
              : {}),
          },
    );
  }
  return [...byId.values()]
    .toSorted((left, right) => (right.downstream ?? 0) - (left.downstream ?? 0))
    .map(({ downstream: _, ...stage }) => stage);
};

/** Folds a run's item events into one entry per item, each stage holding the last status it reported. */
const itemsOf = (events: readonly Trace.PayloadType<typeof Trace.PipelineItem>[]): RunItem[] => {
  type Entry = { title?: string; stages: Map<string, RunItemStage> };
  const items = new Map<string, Entry>();
  for (const { item, title, stage, status, detail } of events) {
    const entry: Entry = items.get(item) ?? { stages: new Map() };
    items.set(item, { title: entry.title ?? title, stages: entry.stages });
    entry.stages.set(stage, { id: stage, status, ...(detail !== undefined ? { detail } : {}) });
  }
  return [...items.entries()].map(([id, { title, stages }]) => ({
    id,
    ...(title !== undefined ? { title } : {}),
    stages: [...stages.values()],
  }));
};

/** The least silence after which a running run can be lost, however quick the routine's runs are. */
export const STALE_RUN_FLOOR_MS = 5 * 60_000;

/** How many of the routine's typical runs a running run may go silent for before it is lost. */
export const STALE_RUN_FACTOR = 3;

/**
 * How long a running run may go silent before it is lost: {@link STALE_RUN_FACTOR} times the median
 * duration of the routine's finished runs, and never less than {@link STALE_RUN_FLOOR_MS}.
 */
export const staleRunTolerance = (runs: readonly RoutineRun[]): number => {
  const durations = runs
    .filter((run) => run.status === 'success' || run.status === 'failure')
    .map((run) => run.duration)
    .sort((left, right) => left - right);
  const median = durations.length > 0 ? durations[Math.floor(durations.length / 2)] : 0;
  return Math.max(STALE_RUN_FLOOR_MS, STALE_RUN_FACTOR * median);
};

export type ReconcileRunsOptions = {
  /** Pids of the processes still live on any runtime this client can see. */
  livePids: ReadonlySet<string>;
  now: number;
  /** Defaults to {@link staleRunTolerance} of the runs themselves. */
  tolerance?: number;
};

/**
 * Joins the runs read from the trace with the live process tree. A run still `pending` whose processes
 * are all gone, and that has been silent for longer than `tolerance`, is `lost`: whatever ran it died
 * before it wrote its end. The run stays in the list, since its events are the only record of what
 * happened; it just stops claiming to run.
 */
export const reconcileRuns = (
  runs: readonly RoutineRun[],
  { livePids, now, tolerance = staleRunTolerance(runs) }: ReconcileRunsOptions,
): RoutineRun[] =>
  runs.map((run) => {
    if (run.status !== 'pending') {
      return run;
    }
    const live =
      livePids.has(run.pid) || run.events.some((event) => event.pid !== undefined && livePids.has(event.pid));
    const lastActivity = run.startedAt + run.duration;
    return live || now - lastActivity <= tolerance ? run : { ...run, status: 'lost' };
  });
