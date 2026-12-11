//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Feed, Obj, Ref } from '@dxos/echo';
import { EID, type EntityId } from '@dxos/keys';

import {
  type RoutineRun,
  STALE_RUN_FACTOR,
  STALE_RUN_FLOOR_MS,
  groupIntoRuns,
  pipelineStages,
  reconcileRuns,
  sinceReplay,
  staleRunTolerance,
  sumStages,
} from './runs.ts';

const TRIGGER_ID = 'aaaaaaaa-0000-0000-0000-000000000001' as EntityId;
const OTHER_TRIGGER_ID = 'bbbbbbbb-0000-0000-0000-000000000002' as EntityId;

describe('groupIntoRuns', () => {
  test('returns empty for no messages', ({ expect }) => {
    const runs = groupIntoRuns([], new Set([TRIGGER_ID]));
    expect(runs).toHaveLength(0);
  });

  test('returns empty when no messages match trigger ids', ({ expect }) => {
    const msg = makeMessage({ pid: 'p1', triggerEntityId: OTHER_TRIGGER_ID });
    const runs = groupIntoRuns([msg], new Set([TRIGGER_ID]));
    expect(runs).toHaveLength(0);
  });

  test('groups a single successful run', ({ expect }) => {
    const start = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationStart.key,
      timestamp: 1000,
    });
    const end = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationEnd.key,
      eventOutcome: 'success',
      timestamp: 3000,
    });
    const runs = groupIntoRuns([start, end], new Set([TRIGGER_ID]));
    expect(runs).toHaveLength(1);
    expect(runs[0].pid).toBe('p1');
    expect(runs[0].status).toBe('success');
    expect(runs[0].startedAt).toBe(1000);
    expect(runs[0].duration).toBe(2000);
  });

  test('marks run as failed when any OperationEnd is failure', ({ expect }) => {
    const start = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationStart.key,
      timestamp: 1000,
    });
    const end = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationEnd.key,
      eventOutcome: 'failure',
      timestamp: 2000,
    });
    const runs = groupIntoRuns([start, end], new Set([TRIGGER_ID]));
    expect(runs[0].status).toBe('failure');
  });

  test('marks run as incomplete when OperationEnd is a run-again failure', ({ expect }) => {
    const start = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationStart.key,
      timestamp: 1000,
    });
    const end = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationEnd.key,
      eventOutcome: 'failure',
      eventErrorCode: Process.RUN_AGAIN_ERROR_CODE,
      timestamp: 2000,
    });
    const runs = groupIntoRuns([start, end], new Set([TRIGGER_ID]));
    expect(runs[0].status).toBe('incomplete');
  });

  test('marks run as incomplete for a legacy run-again failure (message only, no errorCode)', ({ expect }) => {
    const end = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationEnd.key,
      eventOutcome: 'failure',
      eventError: Process.RUN_AGAIN_MESSAGE,
      timestamp: 2000,
    });
    const runs = groupIntoRuns([end], new Set([TRIGGER_ID]));
    expect(runs[0].status).toBe('incomplete');
  });

  test('a genuine failure beats a run-again incomplete', ({ expect }) => {
    const incomplete = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationEnd.key,
      eventOutcome: 'failure',
      eventErrorCode: Process.RUN_AGAIN_ERROR_CODE,
      timestamp: 1000,
    });
    const failure = makeMessage({
      pid: 'p1',
      triggerEntityId: TRIGGER_ID,
      eventType: Trace.OperationEnd.key,
      eventOutcome: 'failure',
      eventErrorCode: 'NetworkError',
      timestamp: 2000,
    });
    const runs = groupIntoRuns([incomplete, failure], new Set([TRIGGER_ID]));
    expect(runs[0].status).toBe('failure');
  });

  test('marks run as pending when no OperationEnd event present', ({ expect }) => {
    const start = makeMessage({ pid: 'p1', triggerEntityId: TRIGGER_ID, timestamp: 1000 });
    const runs = groupIntoRuns([start], new Set([TRIGGER_ID]));
    expect(runs[0].status).toBe('pending');
  });

  test('sorts runs newest first', ({ expect }) => {
    const older = makeMessage({ pid: 'p1', triggerEntityId: TRIGGER_ID, timestamp: 1000 });
    const newer = makeMessage({ pid: 'p2', triggerEntityId: TRIGGER_ID, timestamp: 5000 });
    const runs = groupIntoRuns([older, newer], new Set([TRIGGER_ID]));
    expect(runs[0].pid).toBe('p2');
    expect(runs[1].pid).toBe('p1');
  });

  test('child process messages roll up to root run', ({ expect }) => {
    const parent = makeMessage({ pid: 'p1', triggerEntityId: TRIGGER_ID, timestamp: 1000 });
    const child = makeMessage({ pid: 'p2', parentPid: 'p1', triggerEntityId: TRIGGER_ID, timestamp: 2000 });
    const runs = groupIntoRuns([parent, child], new Set([TRIGGER_ID]));
    // Both messages belong to the same root run 'p1'.
    expect(runs).toHaveLength(1);
    expect(runs[0].pid).toBe('p1');
    expect(runs[0].duration).toBe(1000);
  });

  describe('run-again chain', () => {
    // A run that calls `Operation.runAgain()` continues in a new root process carrying the first
    // invocation's pid as `runId`: one run with several invocations, not a run per invocation.
    const chain = (...ends: { outcome: string; errorCode?: string }[]) =>
      ends.flatMap((end, index) => {
        const pid = `p${index + 1}`;
        const runId = index === 0 ? undefined : 'p1';
        const start = (index + 1) * 1000;
        return [
          makeMessage({ pid, runId, triggerEntityId: TRIGGER_ID, timestamp: start }),
          ...(end.outcome === 'running'
            ? []
            : [
                makeMessage({
                  pid,
                  runId,
                  triggerEntityId: TRIGGER_ID,
                  eventType: Trace.OperationEnd.key,
                  eventOutcome: end.outcome,
                  eventErrorCode: end.errorCode,
                  timestamp: start + 500,
                }),
              ]),
        ];
      });
    const yielded = { outcome: 'failure', errorCode: Process.RUN_AGAIN_ERROR_CODE };

    test('continuations join the run they continue', ({ expect }) => {
      const runs = groupIntoRuns(chain(yielded, yielded, { outcome: 'success' }), new Set([TRIGGER_ID]));
      expect(runs).toHaveLength(1);
      expect(runs[0].pid).toBe('p1');
      expect(runs[0].duration).toBe(2500);
      expect(new Set(runs[0].events.map((event) => event.pid))).toEqual(new Set(['p1', 'p2', 'p3']));
    });

    test('a chain that finished is a success, not incomplete', ({ expect }) => {
      const runs = groupIntoRuns(chain(yielded, { outcome: 'success' }), new Set([TRIGGER_ID]));
      expect(runs[0].status).toBe('success');
    });

    test('a chain whose continuation is still running is pending', ({ expect }) => {
      const runs = groupIntoRuns(chain(yielded, { outcome: 'running' }), new Set([TRIGGER_ID]));
      expect(runs[0].status).toBe('pending');
    });

    test('a chain whose latest invocation yielded is incomplete', ({ expect }) => {
      const runs = groupIntoRuns(chain(yielded, yielded), new Set([TRIGGER_ID]));
      expect(runs[0].status).toBe('incomplete');
    });

    test('a continuation that failed fails the run', ({ expect }) => {
      const runs = groupIntoRuns(chain(yielded, { outcome: 'failure' }), new Set([TRIGGER_ID]));
      expect(runs[0].status).toBe('failure');
    });
  });

  test("a run carries each stage's counts, in the order the stages reported", ({ expect }) => {
    const stages = [
      { id: 'asks-a-question', kind: 'filter', in: 3, out: 1 },
      { id: 'file', kind: 'map', in: 1, out: 1 },
    ];
    // The script runs as a child process of the routine's run, as it does when a manual run invokes it.
    const messages = [
      makeMessage({ pid: 'root', triggerEntityId: TRIGGER_ID, timestamp: 1000 }),
      ...stages.map((stage, index) =>
        makeMessage({
          pid: 'script',
          parentPid: 'root',
          triggerEntityId: TRIGGER_ID,
          eventType: Trace.PipelineStage.key,
          eventData: stage,
          timestamp: 1500 + index,
        }),
      ),
      makeMessage({
        pid: 'root',
        triggerEntityId: TRIGGER_ID,
        eventType: Trace.OperationEnd.key,
        eventOutcome: 'success',
        timestamp: 2000,
      }),
    ];
    const [run] = groupIntoRuns(messages, new Set([TRIGGER_ID]));
    expect(run.status).toBe('success');
    expect(run.stages).toEqual(stages);
    expect(run.error).toBeUndefined();
  });

  test('stages that reported out of order are put in the order of the pipeline', ({ expect }) => {
    // Stages report as they end, so the sink can report before the stage that feeds it.
    const reported = [
      { id: 'Tasks', kind: 'sink', in: 1, out: 1, downstream: 0 },
      { id: 'asks-a-question', kind: 'filter', in: 3, out: 1, downstream: 2 },
      { id: 'file', kind: 'map', in: 1, out: 1, downstream: 1 },
    ];
    const messages = [
      makeMessage({ pid: 'root', triggerEntityId: TRIGGER_ID, timestamp: 1000 }),
      ...reported.map((stage) =>
        makeMessage({
          pid: 'root',
          triggerEntityId: TRIGGER_ID,
          eventType: Trace.PipelineStage.key,
          eventData: stage,
          timestamp: 1500,
        }),
      ),
    ];
    const [run] = groupIntoRuns(messages, new Set([TRIGGER_ID]));
    expect(run.stages?.map((stage) => stage.id)).toEqual(['asks-a-question', 'file', 'Tasks']);
  });

  describe('feed catch-up', () => {
    // Each batch of a feed trigger's catch-up is a root process that carries the first batch's pid as `runId`,
    // and reports the stages and items of its own batch.
    const batch = (opts: {
      pid: string;
      start: number;
      stages: { id: string; kind: string; in: number; out: number; downstream: number; created?: number }[];
      items?: string[];
      outcome?: string;
      /** More of the feed waits past this batch, so its end says the run continues. */
      more?: boolean;
    }) => {
      const runId = opts.pid === 'b1' ? undefined : 'b1';
      return [
        makeMessage({
          pid: opts.pid,
          runId,
          triggerEntityId: TRIGGER_ID,
          timestamp: opts.start,
        }),
        ...opts.stages.map((stage) =>
          makeMessage({
            pid: opts.pid,
            runId,
            triggerEntityId: TRIGGER_ID,
            eventType: Trace.PipelineStage.key,
            eventData: stage,
            timestamp: opts.start + 100,
          }),
        ),
        ...(opts.items ?? []).map((item) =>
          makeMessage({
            pid: opts.pid,
            runId,
            triggerEntityId: TRIGGER_ID,
            eventType: Trace.PipelineItem.key,
            eventData: { stage: 'file', item, status: 'success' },
            timestamp: opts.start + 200,
          }),
        ),
        ...(opts.outcome === undefined
          ? []
          : [
              makeMessage({
                pid: opts.pid,
                runId,
                triggerEntityId: TRIGGER_ID,
                eventType: Trace.OperationEnd.key,
                eventOutcome: opts.outcome,
                eventContinues: opts.more,
                timestamp: opts.start + 500,
              }),
            ]),
      ];
    };

    test('sums each stage across the batches, and keeps the items of every batch', ({ expect }) => {
      const messages = [
        ...batch({
          pid: 'b1',
          start: 1000,
          outcome: 'success',
          more: true,
          items: ['m1', 'm2'],
          stages: [
            { id: 'file', kind: 'map', in: 100, out: 40, downstream: 1, created: 40 },
            { id: 'Tasks', kind: 'sink', in: 40, out: 40, downstream: 0 },
          ],
        }),
        ...batch({
          pid: 'b2',
          start: 2000,
          outcome: 'success',
          items: ['m3'],
          stages: [
            { id: 'Tasks', kind: 'sink', in: 0, out: 0, downstream: 0 },
            { id: 'file', kind: 'map', in: 7, out: 0, downstream: 1 },
          ],
        }),
      ];
      const runs = groupIntoRuns(messages, new Set([TRIGGER_ID]));
      expect(runs).toHaveLength(1);
      expect(runs[0].pid).toBe('b1');
      expect(runs[0].status).toBe('success');
      expect(runs[0].stages).toEqual([
        { id: 'file', kind: 'map', in: 107, out: 40, created: 40 },
        { id: 'Tasks', kind: 'sink', in: 40, out: 40 },
      ]);
      expect(runs[0].items?.map((item) => item.id)).toEqual(['m1', 'm2', 'm3']);
    });

    test('is incomplete between batches while more of the feed follows', ({ expect }) => {
      const messages = [
        ...batch({ pid: 'b1', start: 1000, outcome: 'success', more: true, stages: [] }),
        ...batch({ pid: 'b2', start: 2000, outcome: 'success', more: true, stages: [] }),
      ];
      const [run] = groupIntoRuns(messages, new Set([TRIGGER_ID]));
      expect(run.status).toBe('incomplete');
    });

    test('is pending while an earlier batch runs beside a later one that said the run continues', ({ expect }) => {
      const messages = [
        ...batch({ pid: 'b1', start: 1000, stages: [] }),
        ...batch({ pid: 'b2', start: 1100, outcome: 'success', more: true, stages: [] }),
      ];
      const [run] = groupIntoRuns(messages, new Set([TRIGGER_ID]));
      expect(run.status).toBe('pending');
    });

    test('is pending while a batch beside one that ended is still running', ({ expect }) => {
      const messages = [
        ...batch({ pid: 'b1', start: 1000, outcome: 'success', stages: [] }),
        ...batch({ pid: 'b2', start: 1100, stages: [] }),
      ];
      const [run] = groupIntoRuns(messages, new Set([TRIGGER_ID]));
      expect(run.status).toBe('pending');
    });

    test('a run that ran again counts only the invocation that continued it', ({ expect }) => {
      // The continuation replays the input the yielded invocation had, so adding both would count it twice.
      const stage = (count: number) => ({ id: 'file', kind: 'map', in: count, out: count, downstream: 0 });
      const messages = [
        ...batch({ pid: 'b1', start: 1000, stages: [stage(3)] }),
        makeMessage({
          pid: 'b1',
          triggerEntityId: TRIGGER_ID,
          eventType: Trace.OperationEnd.key,
          eventOutcome: 'failure',
          eventErrorCode: Process.RUN_AGAIN_ERROR_CODE,
          timestamp: 1500,
        }),
        ...batch({ pid: 'b2', start: 2000, outcome: 'success', stages: [stage(5)] }),
      ];
      const [run] = groupIntoRuns(messages, new Set([TRIGGER_ID]));
      expect(run.status).toBe('success');
      expect(run.stages).toEqual([{ id: 'file', kind: 'map', in: 5, out: 5 }]);
    });
  });

  test('a failed run carries its error', ({ expect }) => {
    const messages = [
      makeMessage({ pid: 'root', triggerEntityId: TRIGGER_ID, timestamp: 1000 }),
      makeMessage({
        pid: 'root',
        triggerEntityId: TRIGGER_ID,
        eventType: Trace.OperationEnd.key,
        eventOutcome: 'failure',
        eventError: 'boom',
        timestamp: 2000,
      }),
    ];
    const [run] = groupIntoRuns(messages, new Set([TRIGGER_ID]));
    expect(run.status).toBe('failure');
    expect(run.error).toBe('boom');
  });

  test('a run that ran no pipeline has no stages', ({ expect }) => {
    const [run] = groupIntoRuns([makeMessage({ pid: 'p1', triggerEntityId: TRIGGER_ID })], new Set([TRIGGER_ID]));
    expect(run.stages).toBeUndefined();
  });

  test('deep parent chain (>20 levels) resolves to root run', ({ expect }) => {
    const depth = 25;
    const messages: Trace.Message[] = [];
    for (let i = 1; i <= depth; i++) {
      messages.push(
        makeMessage({
          pid: `p${i}`,
          parentPid: i > 1 ? `p${i - 1}` : undefined,
          triggerEntityId: TRIGGER_ID,
          timestamp: i * 1000,
        }),
      );
    }
    const runs = groupIntoRuns(messages, new Set([TRIGGER_ID]));
    expect(runs).toHaveLength(1);
    expect(runs[0].pid).toBe('p1');
  });

  test('keeps how far each run moved its Cursor', ({ expect }) => {
    const [grouped] = groupIntoRuns(
      [
        makeMessage({ pid: 'p1', triggerEntityId: TRIGGER_ID, timestamp: 1000 }),
        makeMessage({
          pid: 'p1',
          triggerEntityId: TRIGGER_ID,
          eventType: Trace.PipelineSource.key,
          eventData: { cursor: 'cursor-1', from: Feed.START, to: 'b' },
          timestamp: 1500,
        }),
        makeMessage({
          pid: 'p1',
          triggerEntityId: TRIGGER_ID,
          eventType: Trace.OperationEnd.key,
          eventOutcome: 'success',
          timestamp: 2000,
        }),
      ],
      new Set([TRIGGER_ID]),
    );
    expect(grouped.sources).toEqual([{ cursor: 'cursor-1', from: Feed.START, to: 'b' }]);
  });
});

describe('reconcileRuns', () => {
  const NOW = 100_000_000;
  const run = (opts: Partial<RoutineRun> & Pick<RoutineRun, 'pid' | 'status'>): RoutineRun => ({
    startedAt: NOW - 60_000,
    duration: 0,
    events: [],
    ...opts,
  });

  test('the tolerance is a few typical runs, and never below the floor', ({ expect }) => {
    expect(staleRunTolerance([])).toBe(STALE_RUN_FLOOR_MS);
    expect(staleRunTolerance([run({ pid: 'a', status: 'success', duration: 1_000 })])).toBe(STALE_RUN_FLOOR_MS);
    const slow = [10, 20, 30].map((minutes, index) =>
      run({ pid: `r${index}`, status: 'success', duration: minutes * 60_000 }),
    );
    // The median finished run, not the slowest; a running or lost run says nothing about how long runs take.
    expect(staleRunTolerance([...slow, run({ pid: 'p', status: 'pending', duration: 999 * 60_000 })])).toBe(
      STALE_RUN_FACTOR * 20 * 60_000,
    );
  });

  test('a running run silent past the tolerance with no live process is lost', ({ expect }) => {
    const stale = run({ pid: 'stale', status: 'pending', startedAt: NOW - 3_600_000, duration: 0 });
    const [reconciled] = reconcileRuns([stale], { livePids: new Set(), now: NOW, tolerance: 60_000 });
    expect(reconciled.status).toBe('lost');
    // History is kept: the run and its events stay, only the status stops claiming it runs.
    expect(reconciled.pid).toBe('stale');
    expect(reconciled.duration).toBe(0);
  });

  test('a running run within the tolerance is still running', ({ expect }) => {
    const recent = run({ pid: 'recent', status: 'pending', startedAt: NOW - 30_000 });
    const [reconciled] = reconcileRuns([recent], { livePids: new Set(), now: NOW, tolerance: 60_000 });
    expect(reconciled.status).toBe('pending');
  });

  test('staleness counts from the last event, not the start', ({ expect }) => {
    const busy = run({ pid: 'busy', status: 'pending', startedAt: NOW - 3_600_000, duration: 3_600_000 - 1_000 });
    const [reconciled] = reconcileRuns([busy], { livePids: new Set(), now: NOW, tolerance: 60_000 });
    expect(reconciled.status).toBe('pending');
  });

  test('a run with a live process is running however long it has been silent', ({ expect }) => {
    const old = run({
      pid: 'root',
      status: 'pending',
      startedAt: NOW - 3_600_000,
      events: [{ type: Trace.OperationStart.key, timestamp: NOW - 3_600_000, data: {}, pid: 'child' }],
    });
    expect(reconcileRuns([old], { livePids: new Set(['root']), now: NOW, tolerance: 60_000 })[0].status).toBe(
      'pending',
    );
    expect(reconcileRuns([old], { livePids: new Set(['child']), now: NOW, tolerance: 60_000 })[0].status).toBe(
      'pending',
    );
  });

  test('finished runs are left alone', ({ expect }) => {
    const runs = [
      run({ pid: 'ok', status: 'success', startedAt: 0 }),
      run({ pid: 'bad', status: 'failure', startedAt: 0 }),
      run({ pid: 'again', status: 'incomplete', startedAt: 0 }),
    ];
    expect(reconcileRuns(runs, { livePids: new Set(), now: NOW, tolerance: 1 })).toEqual(runs);
  });

  test('grouped trace with a running, a stale and a finished run', ({ expect }) => {
    const messages = [
      makeMessage({ pid: 'finished', triggerEntityId: TRIGGER_ID, timestamp: NOW - 600_000 }),
      makeMessage({
        pid: 'finished',
        triggerEntityId: TRIGGER_ID,
        eventType: Trace.OperationEnd.key,
        eventOutcome: 'success',
        timestamp: NOW - 598_000,
      }),
      makeMessage({ pid: 'stale', triggerEntityId: TRIGGER_ID, timestamp: NOW - 2 * 3_600_000 }),
      makeMessage({ pid: 'running', triggerEntityId: TRIGGER_ID, timestamp: NOW - 5_000 }),
    ];
    const runs = reconcileRuns(groupIntoRuns(messages, new Set([TRIGGER_ID])), { livePids: new Set(), now: NOW });
    expect(runs.map((run) => [run.pid, run.status])).toEqual([
      ['running', 'pending'],
      ['finished', 'success'],
      ['stale', 'lost'],
    ]);
  });
});

// Minimal Ref whose `.uri` is a valid EID.
// EntityId is a branded string — the cast on the caller's side is intentional for test fixtures.
function makeRef(entityId: EntityId): Ref.Ref<never> {
  return Ref.fromURI(EID.make({ entityId })) as Ref.Ref<never>;
}

// Construct a bare-minimum Trace.Message for testing (no ECHO DB required).
function makeMessage(opts: {
  pid: string;
  parentPid?: string;
  runId?: string;
  triggerEntityId?: EntityId;
  eventType?: string;
  eventOutcome?: string;
  eventErrorCode?: string;
  eventError?: string;
  eventContinues?: boolean;
  /** The event's whole payload, for an event that is not an operation's start or end. */
  eventData?: unknown;
  timestamp?: number;
}): Trace.Message {
  const event = {
    type: opts.eventType ?? Trace.OperationStart.key,
    timestamp: opts.timestamp ?? Date.now(),
    data: opts.eventData
      ? opts.eventData
      : opts.eventOutcome
        ? {
            key: 'test',
            outcome: opts.eventOutcome,
            ...(opts.eventErrorCode && { errorCode: opts.eventErrorCode }),
            ...(opts.eventError && { error: opts.eventError }),
            ...(opts.eventContinues && { continues: true }),
          }
        : { key: 'test' },
  } as Trace.Event;
  return Obj.make(Trace.Message, {
    meta: {
      pid: opts.pid,
      parentPid: opts.parentPid,
      runId: opts.runId,
      trigger: opts.triggerEntityId ? makeRef(opts.triggerEntityId) : undefined,
    },
    isEphemeral: false,
    events: [event],
  });
}

describe('sinceReplay', () => {
  /** A run that moved the Cursor from `from` to `to`, its sink passing on `out` items; newest runs come first. */
  const run = (pid: string, from: string | undefined, out: number, status: RoutineRun['status'] = 'success') =>
    ({
      pid,
      startedAt: 0,
      duration: 0,
      status,
      events: [],
      stages: [
        { id: 'file', kind: 'map', in: out * 2, out },
        { id: 'Tasks', kind: 'sink', in: out, out },
      ],
      ...(from !== undefined ? { sources: [{ cursor: 'cursor-1', from, to: `after-${pid}` }] } : {}),
    }) satisfies RoutineRun;

  test('sums the newest run that read from the start and every run after it', ({ expect }) => {
    const runs = [
      run('r4', 'after-r3', 1),
      run('r3', Feed.START, 5),
      run('r2', 'after-r1', 7),
      run('r1', Feed.START, 9),
    ];
    const window = sinceReplay(runs);
    expect(window?.map(({ pid }) => pid)).toEqual(['r4', 'r3']);
    expect(sumStages((window ?? []).flatMap((run) => run.stages ?? []))).toEqual([
      { id: 'file', kind: 'map', in: 12, out: 6 },
      { id: 'Tasks', kind: 'sink', in: 6, out: 6 },
    ]);
  });

  test('a run from the start that failed before it saved gives way to the next, which reads from the start too', ({
    expect,
  }) => {
    const runs = [run('r3', Feed.START, 4), run('r2', Feed.START, 2, 'failure'), run('r1', Feed.START, 9)];
    expect(sinceReplay(runs)?.map(({ pid }) => pid)).toEqual(['r3']);
  });

  test('is undefined when no run says where its Cursor started', ({ expect }) => {
    expect(sinceReplay([run('r2', undefined, 1), run('r1', undefined, 2)])).toBeUndefined();
  });
});

describe('pipelineStages', () => {
  const run = (pid: string, from: string | undefined, stages?: RoutineRun['stages']) =>
    ({
      pid,
      startedAt: 0,
      duration: 0,
      status: 'success',
      events: [],
      ...(stages !== undefined ? { stages } : {}),
      ...(from !== undefined ? { sources: [{ cursor: 'cursor-1', from, to: `after-${pid}` }] } : {}),
    }) satisfies RoutineRun;
  const chain = (out: number) => [
    { id: 'file', kind: 'map', in: out * 2, out },
    { id: 'Tasks', kind: 'sink', in: out, out },
  ];

  test('a pass over the feed that reached no stage shows the last chain at zero, not the counts before it', ({
    expect,
  }) => {
    expect(pipelineStages([run('r2', Feed.START), run('r1', Feed.START, chain(9))])).toEqual([
      { id: 'file', kind: 'map', in: 0, out: 0 },
      { id: 'Tasks', kind: 'sink', in: 0, out: 0 },
    ]);
  });

  test('without a pass over the feed, shows the newest ended run that ran a pipeline', ({ expect }) => {
    expect(pipelineStages([run('r2', undefined), run('r1', undefined, chain(3))])).toEqual(chain(3));
  });
});
