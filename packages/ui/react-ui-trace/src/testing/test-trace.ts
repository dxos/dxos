//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { makeTestProcess } from '@dxos/compute-runtime/testing';
import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Annotation, Obj } from '@dxos/echo';

export const makeProcess = (
  overrides: Partial<Process.Data> & Pick<Process.Data, 'pid' | 'state'> & { name: string },
): Process.Process =>
  makeTestProcess({
    parentPid: null,
    key: `test.process.${overrides.name}`,
    params: { name: overrides.name, annotations: Annotation.buildDictionary(() => {}) },
    environment: {},
    error: null,
    startedAt: Date.now() - 10_000,
    completedAt: Option.none(),
    metrics: { wallTime: 0, inputCount: 0, outputCount: 0 },
    ...overrides,
  });

/** A durable trace message holding one operation event, as a runtime writes it to the space's trace feed. */
export const makeOperationMessage = ({
  meta,
  timestamp,
  end,
}: {
  meta: Trace.Meta;
  timestamp: number;
  /** Writes an `operation.end` with this outcome; an `operation.start` when absent. */
  end?: { outcome: 'success' | 'failure'; error?: string; errorCode?: string; continues?: boolean };
}): Trace.Message =>
  Obj.make(Trace.Message, {
    meta,
    isEphemeral: false,
    events: [
      end === undefined
        ? {
            type: Trace.OperationStart.key,
            timestamp,
            data: { key: meta.processName ?? 'test', name: meta.processName },
          }
        : { type: Trace.OperationEnd.key, timestamp, data: { key: meta.processName ?? 'test', ...end } },
    ],
  });
