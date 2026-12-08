//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Obj, Ref } from '@dxos/echo';
import { EID, type EntityId } from '@dxos/keys';

import { groupIntoRuns } from './runs.ts';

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
