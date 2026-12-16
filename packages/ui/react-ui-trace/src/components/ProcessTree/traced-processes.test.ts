//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import { describe, test } from 'vitest';

import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Annotation } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';

import { makeOperationMessage, makeProcess } from '../../testing/index.ts';
import {
  getProcessOrigin,
  getTracedProcessInfo,
  isRemoteRuntime,
  mergeTracedProcesses,
  processesFromTrace,
  runsFromTrace,
  summarizeRun,
} from './traced-processes.ts';

const SPACE = SpaceId.random();
const NOW = 10_000_000;
const STALE = 60_000;
const edge = { space: SPACE, runtimeName: Trace.CommonRuntimeName.edgeWorkerLoader };

describe('processesFromTrace', () => {
  test('an EDGE invocation with no end is a running remote process', ({ expect }) => {
    const [process] = processesFromTrace(
      [makeOperationMessage({ meta: { pid: 'edge-1', processName: 'Sync', ...edge }, timestamp: NOW - 1_000 })],
      { now: NOW, staleAfterMs: STALE },
    );
    expect(process.pid).toBe('edge-1');
    expect(process.state).toBe(Process.State.RUNNING);
    expect(process.params.name).toBe('Sync');
    expect(process.startedAt).toBe(NOW - 1_000);
    expect(process.environment.space).toBe(SPACE);
    const info = getTracedProcessInfo(process);
    expect(info?.lost).toBe(false);
    expect(isRemoteRuntime(info)).toBe(true);
  });

  test('an ended invocation takes the outcome of its end', ({ expect }) => {
    const meta = { pid: 'edge-1', processName: 'Sync', ...edge };
    const succeeded = processesFromTrace(
      [
        makeOperationMessage({ meta, timestamp: 1_000 }),
        makeOperationMessage({ meta, timestamp: 3_500, end: { outcome: 'success' } }),
      ],
      { now: NOW },
    );
    expect(succeeded[0].state).toBe(Process.State.SUCCEEDED);
    expect(succeeded[0].completedAt).toEqual(Option.some(3_500));
    expect(succeeded[0].metrics.wallTime).toBe(2_500);

    const failed = processesFromTrace(
      [
        makeOperationMessage({ meta, timestamp: 1_000 }),
        makeOperationMessage({ meta, timestamp: 2_000, end: { outcome: 'failure', error: 'boom' } }),
      ],
      { now: NOW },
    );
    expect(failed[0].state).toBe(Process.State.FAILED);
    expect(failed[0].error?.message).toBe('boom');
  });

  test('a run-again yield ends its invocation without failing it', ({ expect }) => {
    const meta = { pid: 'edge-1', ...edge };
    const [process] = processesFromTrace(
      [
        makeOperationMessage({ meta, timestamp: 1_000 }),
        makeOperationMessage({
          meta,
          timestamp: 2_000,
          end: { outcome: 'failure', errorCode: Process.RUN_AGAIN_ERROR_CODE, error: Process.RUN_AGAIN_MESSAGE },
        }),
      ],
      { now: NOW },
    );
    expect(process.state).toBe(Process.State.SUCCEEDED);
    expect(process.error).toBeNull();
  });

  test('an invocation silent past the tolerance is lost, ended at its last event', ({ expect }) => {
    const [process] = processesFromTrace(
      [makeOperationMessage({ meta: { pid: 'edge-1', ...edge }, timestamp: NOW - STALE - 1 })],
      { now: NOW, staleAfterMs: STALE },
    );
    expect(process.state).toBe(Process.State.TERMINATED);
    expect(process.completedAt).toEqual(Option.some(NOW - STALE - 1));
    expect(getTracedProcessInfo(process)?.lost).toBe(true);
  });

  test('a message with no runtime name is traced but not marked remote', ({ expect }) => {
    const [process] = processesFromTrace(
      [makeOperationMessage({ meta: { pid: 'p1', space: SPACE }, timestamp: NOW })],
      { now: NOW },
    );
    const info = getTracedProcessInfo(process);
    expect(info).toBeDefined();
    expect(isRemoteRuntime(info)).toBe(false);
  });

  test('a fragment with no start in the window is left out', ({ expect }) => {
    const processes = processesFromTrace(
      [makeOperationMessage({ meta: { pid: 'p1', ...edge }, timestamp: 2_000, end: { outcome: 'success' } })],
      { now: NOW },
    );
    expect(processes).toHaveLength(0);
  });

  test('a child keeps its parent and the environment falls back to the feed space', ({ expect }) => {
    const processes = processesFromTrace(
      [
        makeOperationMessage({ meta: { pid: 'root' }, timestamp: NOW }),
        makeOperationMessage({ meta: { pid: 'child', parentPid: 'root' }, timestamp: NOW }),
      ],
      { now: NOW, space: SPACE },
    );
    const child = processes.find((process) => process.pid === 'child');
    expect(child?.parentPid).toBe('root');
    expect(child?.environment.space).toBe(SPACE);
  });

  test('keeps every running tree and only the newest finished ones, each with its children', ({ expect }) => {
    const finished = (index: number) => [
      makeOperationMessage({ meta: { pid: `done-${index}`, ...edge }, timestamp: index * 100 }),
      makeOperationMessage({
        meta: { pid: `child-${index}`, parentPid: `done-${index}`, ...edge },
        timestamp: index * 100,
      }),
      makeOperationMessage({
        meta: { pid: `done-${index}`, ...edge },
        timestamp: index * 100 + 50,
        end: { outcome: 'success' },
      }),
      makeOperationMessage({
        meta: { pid: `child-${index}`, parentPid: `done-${index}`, ...edge },
        timestamp: index * 100 + 50,
        end: { outcome: 'success' },
      }),
    ];
    const processes = processesFromTrace(
      [...[1, 2, 3, 4].flatMap(finished), makeOperationMessage({ meta: { pid: 'live', ...edge }, timestamp: NOW })],
      { now: NOW, historyLimit: 2 },
    );
    expect(processes.map((process) => process.pid).sort()).toEqual(
      ['child-3', 'child-4', 'done-3', 'done-4', 'live'].sort(),
    );
  });
});

describe('mergeTracedProcesses', () => {
  test("the live tree's own process wins over its trace", ({ expect }) => {
    const live = [makeProcess({ pid: Process.ID.make('p1'), name: 'Local', state: Process.State.RUNNING })];
    const traced = processesFromTrace(
      [
        makeOperationMessage({ meta: { pid: 'p1', ...edge }, timestamp: NOW }),
        makeOperationMessage({ meta: { pid: 'edge-1', ...edge }, timestamp: NOW }),
      ],
      { now: NOW },
    );
    const merged = mergeTracedProcesses(live, traced);
    expect(merged.map((process) => process.pid)).toEqual(['p1', 'edge-1']);
    expect(getTracedProcessInfo(merged[0])).toBeUndefined();
    expect(getTracedProcessInfo(merged[1])).toBeDefined();
  });

  test('returns the live tree itself when the trace adds nothing', ({ expect }) => {
    const live = [makeProcess({ pid: Process.ID.make('p1'), name: 'Local', state: Process.State.RUNNING })];
    expect(mergeTracedProcesses(live, [])).toBe(live);
  });
});

describe('getProcessOrigin', () => {
  // EDGE's process host lists the participant process, so the live tree holds it and its trace is dropped.
  const listedFromEdge = (pid: string) =>
    makeProcess({
      pid: Process.ID.make(pid),
      name: 'Meeting participant',
      state: Process.State.RUNNING,
      params: {
        name: 'Meeting participant',
        annotations: Annotation.buildDictionary((dictionary) =>
          Annotation.setDictionary(dictionary, Process.LocationAnnotation, { kind: 'edge', space: SPACE }),
        ),
      },
    });

  test('a live process the EDGE manager lists is remote, though the live tree shadows its trace', ({ expect }) => {
    const traced = processesFromTrace([makeOperationMessage({ meta: { pid: 'p1', ...edge }, timestamp: NOW })], {
      now: NOW,
    });
    const [process] = mergeTracedProcesses([listedFromEdge('p1')], traced);
    expect(getTracedProcessInfo(process)).toBeUndefined();
    expect(getProcessOrigin(process)).toEqual({ kind: 'remote' });
  });

  test('a traced EDGE process is remote and names its runtime', ({ expect }) => {
    const [process] = processesFromTrace([makeOperationMessage({ meta: { pid: 'p1', ...edge }, timestamp: NOW })], {
      now: NOW,
    });
    expect(getProcessOrigin(process)).toEqual({ kind: 'remote', runtimeName: edge.runtimeName });
  });

  test('a traced process with no runtime name is traced; a local one has no origin', ({ expect }) => {
    const [traced] = processesFromTrace([makeOperationMessage({ meta: { pid: 'p1', space: SPACE }, timestamp: NOW })], {
      now: NOW,
    });
    expect(getProcessOrigin(traced)).toEqual({ kind: 'traced' });
    const local = makeProcess({ pid: Process.ID.make('p2'), name: 'Local', state: Process.State.RUNNING });
    expect(getProcessOrigin(local)).toBeUndefined();
  });
});

/** A feed catch-up's batches: each its own pid, the later ones naming the first as their run. */
const catchUp = (ends: readonly boolean[]) =>
  ends.flatMap((continues, index) => {
    const meta = {
      pid: `batch-${index}`,
      ...(index > 0 ? { runId: 'batch-0' } : {}),
      ...(continues ? { continues } : {}),
    };
    return [
      makeOperationMessage({ meta, timestamp: index * 100 }),
      makeOperationMessage({ meta, timestamp: index * 100 + 50, end: { outcome: 'success' } }),
    ];
  });

describe('runsFromTrace', () => {
  test("a catch-up's batches belong to the run of its first", ({ expect }) => {
    const runs = runsFromTrace([
      ...catchUp([true, true, false]),
      makeOperationMessage({ meta: { pid: 'alone' }, timestamp: 0 }),
    ]);
    expect([...runs.entries()]).toEqual([
      ['batch-0', { runId: 'batch-0', continues: true }],
      ['batch-1', { runId: 'batch-0', continues: true }],
      ['batch-2', { runId: 'batch-0', continues: false }],
    ]);
  });

  test('a first invocation whose end says the run continues is a run before the next one starts', ({ expect }) => {
    expect(runsFromTrace(catchUp([true])).get('batch-0')).toEqual({ runId: 'batch-0', continues: true });
  });
});

describe('summarizeRun', () => {
  const invocation = (pid: string, state: Process.State, startedAt: number, completedAt?: number) =>
    makeProcess({
      pid: Process.ID.make(pid),
      name: pid,
      state,
      startedAt,
      completedAt: Option.fromUndefinedOr(completedAt),
    });

  test('runs while an invocation runs, or while the latest to end says another follows', ({ expect }) => {
    const runs = runsFromTrace(catchUp([true, true]));
    expect(
      summarizeRun(
        [invocation('batch-0', Process.State.SUCCEEDED, 0, 50), invocation('batch-1', Process.State.RUNNING, 100)],
        runs,
      ).state,
    ).toBe(Process.State.RUNNING);
    expect(
      summarizeRun(
        [
          invocation('batch-0', Process.State.SUCCEEDED, 0, 50),
          invocation('batch-1', Process.State.SUCCEEDED, 100, 150),
        ],
        runs,
      ).state,
    ).toBe(Process.State.RUNNING);
  });

  test('once over, spans its invocations and fails if any failed', ({ expect }) => {
    const runs = runsFromTrace(catchUp([true, false]));
    expect(
      summarizeRun(
        [
          invocation('batch-0', Process.State.SUCCEEDED, 0, 50),
          invocation('batch-1', Process.State.SUCCEEDED, 100, 150),
        ],
        runs,
      ),
    ).toEqual({ state: Process.State.SUCCEEDED, startedAt: 0, completedAt: 150 });
    expect(
      summarizeRun(
        [invocation('batch-0', Process.State.FAILED, 0, 50), invocation('batch-1', Process.State.SUCCEEDED, 100, 150)],
        runs,
      ).state,
    ).toBe(Process.State.FAILED);
  });
});
