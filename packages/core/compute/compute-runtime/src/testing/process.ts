//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';

import * as Process from '@dxos/compute/Process';
import { type Annotation } from '@dxos/echo';

import { makeProcessSnapshot } from '../process-snapshot.ts';

/**
 * A process known only from its data, for fixtures and stories; its live members throw.
 */
export const makeTestProcess = (data: Process.Data): Process.Process => makeProcessSnapshot(data);

/**
 * A process manager that serves only its current process, one carrying `annotations`: what a handler that asks who it
 * works for (`Agent.currentSession`, `Agent.currentAgent`) reads. Every other member throws.
 */
export const layerCurrentProcess = (annotations: Annotation.Dictionary): Layer.Layer<Process.ManagerService> =>
  Layer.mock(Process.ManagerService, {
    processTreeAtom: Atom.make([]),
    current: Effect.succeed(
      makeTestProcess({
        pid: Process.ID.make('current'),
        parentPid: null,
        key: 'com.example.process.current',
        params: { name: null, annotations },
        environment: {},
        state: Process.State.RUNNING,
        error: null,
        startedAt: 0,
        completedAt: Option.none(),
        metrics: { wallTime: 0, inputCount: 0, outputCount: 0 },
      }),
    ),
  });
