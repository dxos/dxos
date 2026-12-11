//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Queue from 'effect/Queue';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Stream from 'effect/Stream';
import { expect } from 'vitest';

import {
  ProcessManager,
  ProcessOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';

import * as FakeSpeakerProcess from './FakeSpeakerProcess.ts';

const layer = ProcessOperationInvoker.layer.pipe(
  Layer.provideMerge(UnifiedProcessManager.layer),
  Layer.provideMerge(
    ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
  ),
  Layer.provideMerge(RemoteProcessManager.layerNoop),
  Layer.provideMerge(RemoteTraceMonitor.layerNoop),
  Layer.provide(ServiceBroker.layerRequirements()),
  Layer.provide(KeyValueStore.layerMemory),
  Layer.provideMerge(OperationHandlerSet.provide(OperationHandlerSet.empty)),
  Layer.provideMerge(Registry.layer),
  Layer.provide(Trace.layerNoop),
);

const SPEAKER: FakeSpeakerProcess.Speaker = { roomId: 'echo://room', id: 'astrid', name: 'Astrid Holm', src: 'a.webm' };

describe('FakeSpeakerProcess', () => {
  it.live('enters, speaks its lines on the clock, pauses at the cut and leaves on stop', () =>
    Effect.gen(function* () {
      const { stage, record } = recordingStage();
      const { handle, statuses, reached } = yield* spawn(stage);

      yield* handle.submitInput({ _tag: 'join', speaker: SPEAKER });
      // A speaker plays once it is in the call, as the cast waits for it to be.
      yield* reached('live');
      yield* handle.submitInput({
        _tag: 'play',
        // The second line runs past the cut, so it is never heard to its end.
        part: {
          lines: [
            { start: 0.05, end: 0.1 },
            { start: 0.15, end: 0.5 },
          ],
          duration: 0.2,
        },
      });
      // After the first line, then at the cut.
      yield* reached('live');
      yield* reached('live');
      yield* handle.submitInput({ _tag: 'stop' });

      expect([...(yield* Fiber.join(statuses))]).toEqual([
        { status: 'joining' },
        { status: 'live', detail: 'seated' },
        { status: 'speaking', detail: 'seated' },
        { status: 'live', detail: 'seated' },
        { status: 'speaking', detail: 'seated' },
        { status: 'live', detail: 'seated' },
        { status: 'left' },
      ]);
      expect(record).toEqual(['enter Astrid Holm', 'play', 'pause', 'leave']);
      expect(handle.status.exit._tag).toBe('Some');
    }).pipe(Effect.provide(layer)),
  );

  it.live('a speaker that cannot enter fails and says why', () =>
    Effect.gen(function* () {
      const { stage, record } = recordingStage(async () => {
        throw new Error('No track.');
      });
      const { handle, statuses } = yield* spawn(stage);

      yield* handle.submitInput({ _tag: 'join', speaker: SPEAKER });

      expect([...(yield* Fiber.join(statuses))]).toEqual([
        { status: 'joining' },
        { status: 'failed', detail: 'No track.' },
      ]);
      expect(record).toEqual([]);
    }).pipe(Effect.provide(layer)),
  );

  it.live('a speaker whose process ends while it is entering leaves the seat it is then given', () =>
    Effect.gen(function* () {
      const gate = Promise.withResolvers<void>();
      const { stage, record, left } = recordingStage(() => gate.promise);
      const { handle, reached } = yield* spawn(stage);

      yield* handle.submitInput({ _tag: 'join', speaker: SPEAKER });
      yield* reached('joining');
      yield* handle.terminate();
      gate.resolve();
      yield* Effect.promise(() => left);

      expect(record).toEqual(['enter Astrid Holm', 'leave']);
    }).pipe(Effect.provide(layer)),
  );
});

/** A stage with nothing behind it that records what a speaker does on it; `left` resolves when the speaker leaves. */
const recordingStage = (enter?: () => Promise<void>) => {
  const record: string[] = [];
  const leaving = Promise.withResolvers<void>();
  const stage: FakeSpeakerProcess.Stage = {
    enter: async (speaker) => {
      await enter?.();
      record.push(`enter ${speaker.name}`);
      return {
        detail: 'seated',
        play: async () => void record.push('play'),
        pause: () => void record.push('pause'),
        leave: async () => {
          record.push('leave');
          leaving.resolve();
        },
      };
    },
  };
  return { stage, record, left: leaving.promise };
};

/** Spawns a speaker and collects the statuses it reports until it ends; `reached` waits for the next one of a kind. */
const spawn = (stage: FakeSpeakerProcess.Stage) =>
  Effect.gen(function* () {
    const manager = yield* ProcessManager.Service;
    const handle = yield* manager.spawn(FakeSpeakerProcess.make(stage));
    const reported = yield* Queue.unbounded<FakeSpeakerProcess.Output>();
    const statuses = yield* handle.subscribeOutputs().pipe(
      Stream.tap((output) => Queue.offer(reported, output)),
      Stream.runCollect,
      Effect.forkChild,
    );
    const reached = (status: FakeSpeakerProcess.Output['status']) =>
      Effect.gen(function* () {
        while ((yield* Queue.take(reported)).status !== status) {
          // Not this one.
        }
      });
    return { handle, statuses, reached };
  });
