//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { makeProcessSnapshot } from '@dxos/compute-runtime';
import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Annotation } from '@dxos/echo';
import { SpaceId, URI } from '@dxos/keys';

import { DEFAULT_SPAN_TIMEOUT_MS } from '../../execution-graph/index.ts';

/**
 * Stamped on a process this client knows only from the space's trace feed: it runs (or ran) on another
 * runtime — EDGE, another peer, an earlier session — so there is no live handle behind it.
 */
export const TracedProcessAnnotation = Annotation.make({
  id: 'org.dxos.process.traced',
  schema: Schema.Struct({
    /** `Trace.Meta.runtimeName` of its messages; absent when the writer did not say. */
    runtimeName: Schema.optional(Schema.String),
    /** Timestamp (epoch ms) of its newest event. */
    lastActivity: Schema.Number,
    /** It never recorded an end and has been silent past the stale tolerance. */
    lost: Schema.Boolean,
  }),
});

export type TracedProcessInfo = Schema.Schema.Type<typeof TracedProcessAnnotation.schema>;

/** How a process is known to this client: its own runtime, or the trace alone. */
export const getTracedProcessInfo = (process: Pick<Process.Data, 'params'>): TracedProcessInfo | undefined =>
  Annotation.getDictionary(process.params.annotations, TracedProcessAnnotation).pipe(Option.getOrUndefined);

/** Whether the trace says the process ran on an EDGE runtime. */
export const isRemoteRuntime = (info: TracedProcessInfo | undefined): boolean =>
  info?.runtimeName !== undefined && Trace.isEdgeRuntime(Trace.RuntimeName.make(info.runtimeName));

/** Where a row's process runs, as this client knows it: on EDGE, or elsewhere and known only from the trace. */
export type ProcessOrigin = { kind: 'remote'; runtimeName?: string } | { kind: 'traced' };

/**
 * The process's origin; absent for this client's own. A process EDGE hosts is remote whether it reaches the tree from
 * the trace or listed by the EDGE process manager, whose live entry shadows its trace.
 */
export const getProcessOrigin = (process: Pick<Process.Data, 'params'>): ProcessOrigin | undefined => {
  const traced = getTracedProcessInfo(process);
  if (isRemoteRuntime(traced)) {
    return { kind: 'remote', runtimeName: traced?.runtimeName };
  }
  const location = Annotation.getDictionary(process.params.annotations, Process.LocationAnnotation).pipe(
    Option.getOrUndefined,
  );
  if (location?.kind === 'edge') {
    return { kind: 'remote' };
  }
  return traced ? { kind: 'traced' } : undefined;
};

/**
 * Finished traced roots kept: the trace window holds every earlier invocation, and listing each one would
 * bury the processes that are live.
 */
export const TRACED_HISTORY_LIMIT = 10;

export type ProcessesFromTraceOptions = {
  /** Space the trace feed belongs to; the environment of a message that does not name its own. */
  space?: SpaceId;
  /** Clock the stale rule reads; defaults to `Date.now()`. */
  now?: number;
  /** Silence after which a process that never ended is lost. */
  staleAfterMs?: number;
  historyLimit?: number;
};

type Accumulator = {
  pid: string;
  parentPid?: string;
  meta: Trace.Meta;
  key?: string;
  name?: string;
  startedAt?: number;
  lastActivity: number;
  open: number;
  end?: { timestamp: number; outcome: 'success' | 'failure'; error?: string; runAgain: boolean };
  exited?: { timestamp: number; outcome: 'succeeded' | 'failed' | 'terminated' };
};

/**
 * The processes the trace feed reports, as process-tree entries. A process appears once its
 * `operation.start` is in the window; it is RUNNING until its starts are balanced by ends, then
 * SUCCEEDED or FAILED by its last end. One that never ends and has been silent past `staleAfterMs` is
 * TERMINATED and marked `lost`, since the runtime that would have ended it is gone.
 */
export const processesFromTrace = (
  messages: readonly Trace.Message[],
  {
    space,
    now = Date.now(),
    staleAfterMs = DEFAULT_SPAN_TIMEOUT_MS,
    historyLimit = TRACED_HISTORY_LIMIT,
  }: ProcessesFromTraceOptions = {},
): Process.Process[] => {
  const byPid = new Map<string, Accumulator>();
  for (const message of messages) {
    const pid = message.meta.pid;
    if (pid === undefined) {
      continue;
    }
    for (const event of message.events) {
      const entry: Accumulator = byPid.get(pid) ?? { pid, meta: message.meta, lastActivity: event.timestamp, open: 0 };
      byPid.set(pid, entry);
      entry.parentPid ??= message.meta.parentPid;
      entry.lastActivity = Math.max(entry.lastActivity, event.timestamp);
      if (Trace.isOfType(Trace.OperationStart, event)) {
        entry.open++;
        if (entry.startedAt === undefined || event.timestamp < entry.startedAt) {
          entry.startedAt = event.timestamp;
          entry.key = event.data.key;
          entry.name = event.data.name;
          entry.meta = message.meta;
        }
      } else if (Trace.isOfType(Trace.OperationEnd, event)) {
        entry.open--;
        if (entry.end === undefined || event.timestamp >= entry.end.timestamp) {
          entry.end = {
            timestamp: event.timestamp,
            outcome: event.data.outcome,
            error: event.data.error,
            runAgain: isRunAgain(event.data),
          };
        }
      } else if (Trace.isOfType(Process.ExitedEvent, event)) {
        entry.exited = { timestamp: event.timestamp, outcome: event.data.outcome };
      }
    }
  }

  const processes = new Map<string, Process.Process>();
  for (const entry of byPid.values()) {
    if (entry.startedAt === undefined) {
      // Only a fragment of it is in the window: there is no start to time it from.
      continue;
    }
    processes.set(entry.pid, toProcess(entry, entry.startedAt, { space, now, staleAfterMs }));
  }

  return keepRecent(processes, historyLimit);
};

/** Ends written before `errorCode` existed say run-again by their message. */
const isRunAgain = (data: Pick<Trace.PayloadType<typeof Trace.OperationEnd>, 'error' | 'errorCode'>): boolean =>
  data.errorCode === Process.RUN_AGAIN_ERROR_CODE ||
  (data.errorCode === undefined && data.error === Process.RUN_AGAIN_MESSAGE);

/** One invocation of a run that spans several: a feed catch-up's batches, or `Operation.runAgain()` continuations. */
export type ProcessRun = {
  /** Pid of the run's first invocation (`Trace.Meta.runId`). */
  runId: string;
  /** Its latest end said another invocation carries the run on. */
  continues: boolean;
};

/**
 * The invocations of every run in the trace that spans several, by pid. An invocation the run has not
 * reached yet is not in the trace, so a first invocation counts once its end says the run continues.
 */
export const runsFromTrace = (messages: readonly Trace.Message[]): Map<string, ProcessRun> => {
  const runIds = new Map<string, string>();
  const ends = new Map<string, { timestamp: number; continues: boolean }>();
  for (const message of messages) {
    const pid = message.meta.pid;
    if (pid === undefined) {
      continue;
    }
    // A first invocation's messages carry no `runId`: its own pid is the run's.
    if (message.meta.runId !== undefined) {
      runIds.set(pid, message.meta.runId);
    } else if (!runIds.has(pid)) {
      runIds.set(pid, pid);
    }
    for (const event of message.events) {
      if (Trace.isOfType(Trace.OperationEnd, event)) {
        const previous = ends.get(pid);
        if (previous === undefined || event.timestamp >= previous.timestamp) {
          ends.set(pid, {
            timestamp: event.timestamp,
            continues: event.data.outcome === 'success' ? message.meta.continues === true : isRunAgain(event.data),
          });
        }
      }
    }
  }

  const sizes = new Map<string, number>();
  for (const runId of runIds.values()) {
    sizes.set(runId, (sizes.get(runId) ?? 0) + 1);
  }
  const runs = new Map<string, ProcessRun>();
  for (const [pid, runId] of runIds) {
    const continues = ends.get(pid)?.continues ?? false;
    if ((sizes.get(runId) ?? 0) > 1 || continues) {
      runs.set(pid, { runId, continues });
    }
  }
  return runs;
};

/** URI of the trigger that fired each process, by pid: the trace is the only record of it, a process holds none. */
export const triggersFromTrace = (messages: readonly Trace.Message[]): Map<string, string> => {
  const triggers = new Map<string, string>();
  for (const { meta } of messages) {
    if (meta.pid !== undefined && meta.trigger !== undefined) {
      triggers.set(meta.pid, meta.trigger.uri.toString());
    }
  }
  return triggers;
};

export type RunSummary = {
  state: Process.State;
  startedAt: number;
  /** Absent while the run goes on. */
  completedAt?: number;
};

/**
 * A run's state across its invocations. It runs while any invocation does, and between invocations while the
 * latest to end said another carries it on; once over, any failure fails it.
 */
export const summarizeRun = (
  invocations: readonly Process.Process[],
  runs: ReadonlyMap<string, ProcessRun>,
): RunSummary => {
  const startedAt = Math.min(...invocations.map((process) => process.startedAt));
  const ended = invocations.filter((process) => Process.isExited(process.state));
  const latest = ended.reduce<Process.Process | undefined>(
    (current, process) =>
      current === undefined ||
      Option.getOrElse(process.completedAt, () => 0) > Option.getOrElse(current.completedAt, () => 0)
        ? process
        : current,
    undefined,
  );
  if (ended.length < invocations.length || (latest !== undefined && runs.get(latest.pid)?.continues === true)) {
    return { state: Process.State.RUNNING, startedAt };
  }
  const state = invocations.some((process) => process.state === Process.State.FAILED)
    ? Process.State.FAILED
    : invocations.some((process) => process.state === Process.State.TERMINATED)
      ? Process.State.TERMINATED
      : Process.State.SUCCEEDED;
  return { state, startedAt, completedAt: latest && Option.getOrElse(latest.completedAt, () => startedAt) };
};

const toProcess = (
  entry: Accumulator,
  startedAt: number,
  { space, now, staleAfterMs }: { space?: SpaceId; now: number; staleAfterMs: number },
): Process.Process => {
  const { state, completedAt, error, lost } = settle(entry, now, staleAfterMs);
  const info: TracedProcessInfo = {
    ...(entry.meta.runtimeName !== undefined ? { runtimeName: entry.meta.runtimeName } : {}),
    lastActivity: entry.lastActivity,
    lost,
  };
  const environmentSpace = SpaceId.isValid(entry.meta.space) ? entry.meta.space : space;
  const conversation = entry.meta.conversation?.uri;
  return makeProcessSnapshot({
    pid: Process.ID.make(entry.pid),
    parentPid: entry.parentPid !== undefined ? Process.ID.make(entry.parentPid) : null,
    key: entry.key ?? entry.meta.processName ?? entry.pid,
    params: {
      name: entry.name ?? entry.meta.processName ?? entry.key ?? null,
      annotations: Annotation.buildDictionary((dictionary) =>
        Annotation.setDictionary(dictionary, TracedProcessAnnotation, info),
      ),
    },
    environment: {
      ...(environmentSpace !== undefined ? { space: environmentSpace } : {}),
      ...(conversation !== undefined ? { conversation: URI.make(conversation) } : {}),
    },
    state,
    error,
    startedAt,
    completedAt: Option.fromUndefinedOr(completedAt),
    metrics: { wallTime: (completedAt ?? entry.lastActivity) - startedAt, inputCount: 0, outputCount: 0 },
  });
};

const settle = (
  entry: Accumulator,
  now: number,
  staleAfterMs: number,
): Pick<Process.Data, 'state' | 'error'> & { completedAt?: number; lost: boolean } => {
  if (entry.exited) {
    const state =
      entry.exited.outcome === 'succeeded'
        ? Process.State.SUCCEEDED
        : entry.exited.outcome === 'failed'
          ? Process.State.FAILED
          : Process.State.TERMINATED;
    return { state, error: endError(entry), completedAt: entry.exited.timestamp, lost: false };
  }
  if (entry.open <= 0 && entry.end) {
    // A run-again yield ended this invocation cleanly: the run carries on in its continuation.
    const failed = entry.end.outcome === 'failure' && !entry.end.runAgain;
    return {
      state: failed ? Process.State.FAILED : Process.State.SUCCEEDED,
      error: failed ? endError(entry) : null,
      completedAt: entry.end.timestamp,
      lost: false,
    };
  }
  if (now - entry.lastActivity > staleAfterMs) {
    return { state: Process.State.TERMINATED, error: null, completedAt: entry.lastActivity, lost: true };
  }
  return { state: Process.State.RUNNING, error: null, lost: false };
};

const endError = (entry: Accumulator): Process.Data['error'] =>
  entry.end?.outcome === 'failure' && !entry.end.runAgain
    ? { name: 'Error', message: entry.end.error ?? 'Failed' }
    : null;

/** Every running tree, and the `historyLimit` newest finished ones; a child goes with its root. */
const keepRecent = (processes: Map<string, Process.Process>, historyLimit: number): Process.Process[] => {
  const rootOf = (process: Process.Process): Process.Process => {
    let current = process;
    const visited = new Set<string>();
    while (current.parentPid !== null && !visited.has(current.pid)) {
      visited.add(current.pid);
      const parent = processes.get(current.parentPid);
      if (parent === undefined) {
        break;
      }
      current = parent;
    }
    return current;
  };

  const roots = [...processes.values()].filter((process) => rootOf(process) === process);
  const finished = roots
    .filter((process) => Process.isExited(process.state))
    .sort((left, right) => Option.getOrElse(right.completedAt, () => 0) - Option.getOrElse(left.completedAt, () => 0));
  const kept = new Set([
    ...roots.filter((process) => !Process.isExited(process.state)).map((process) => process.pid),
    ...finished.slice(0, historyLimit).map((process) => process.pid),
  ]);
  return [...processes.values()].filter((process) => kept.has(rootOf(process).pid));
};

/**
 * The live tree with the traced processes it does not hold. A pid the live tree holds is this client's
 * own process, whose state is authoritative; the trace only fills in what ran elsewhere.
 */
export const mergeTracedProcesses = (
  live: readonly Process.Process[],
  traced: readonly Process.Process[],
): readonly Process.Process[] => {
  if (traced.length === 0) {
    return live;
  }
  const livePids = new Set(live.map((process) => process.pid));
  const extra = traced.filter((process) => !livePids.has(process.pid));
  return extra.length === 0 ? live : [...live, ...extra];
};
