//
// Copyright 2026 DXOS.org
//

import { it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import * as TestClock from 'effect/testing/TestClock';
import { describe, test } from 'vitest';

import * as Trace from '@dxos/compute/Trace';
import { Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EID } from '@dxos/keys';

import * as RemoteTraceMonitor from './RemoteTraceMonitor.ts';

// DX-1125: the swarm-backed remote monitor derives the coarse subscription tag from the filter,
// decodes each broadcast payload, and re-applies the exact filter client-side.

const broadcast = (meta: Trace.Meta, type: string): RemoteTraceMonitor.SwarmTraceBroadcast => {
  const message = { meta, isEphemeral: true, events: [{ timestamp: 0, type, data: {} }] };
  return { payload: Trace.encodeTraceMessage(message), tags: Trace.messageToTags(message) };
};

describe('createSwarmRemoteTraceMonitor', () => {
  test('subscribes with the coarse tag and re-applies the exact filter', async ({ expect }) => {
    const requestedTags: string[][] = [];
    const monitor = RemoteTraceMonitor.createSwarmRemoteTraceMonitor({
      subscribe: (tags) => {
        requestedTags.push(tags);
        return Stream.fromIterable([
          broadcast({ pid: 'p1', space: 'SPACE1' }, 'status.update'), // matches
          broadcast({ pid: 'p1', space: 'SPACE1' }, 'operation.end'), // wrong event type
          broadcast({ pid: 'p2', space: 'SPACE1' }, 'status.update'), // wrong pid
        ]);
      },
    });

    const collected = await EffectEx.runPromise(
      Stream.runCollect(monitor.subscribeToTraceMessages({ type: 'status.update', pid: 'p1' })),
    );
    const messages = collected;

    // Coarse subscription uses the most selective present dimension (pid over type).
    expect(requestedTags).toEqual([['pid:p1']]);
    // Only the message matching the full AND filter survives.
    expect(messages).toHaveLength(1);
    expect(messages[0].meta.pid).toBe('p1');
    expect(messages[0].events[0].type).toBe('status.update');
  });

  test('a payload that does not decode is dropped and the messages after it still arrive', async ({ expect }) => {
    const monitor = RemoteTraceMonitor.createSwarmRemoteTraceMonitor({
      subscribe: () =>
        Stream.fromIterable([
          { payload: new Uint8Array([0x0a, 0x02, 0x08, 0x01]) },
          broadcast({ pid: 'p1', space: 'SPACE1' }, 'status.update'),
        ]),
    });

    const messages = await EffectEx.runPromise(
      Stream.runCollect(monitor.subscribeToTraceMessages({ type: 'status.update' })),
    );

    expect(messages.map((message) => message.meta.pid)).toEqual(['p1']);
  });

  test('empty filter subscribes with no tags (matches nothing at the swarm)', async ({ expect }) => {
    const requestedTags: string[][] = [];
    const monitor = RemoteTraceMonitor.createSwarmRemoteTraceMonitor({
      subscribe: (tags) => {
        requestedTags.push(tags);
        return Stream.empty;
      },
    });
    await EffectEx.runPromise(Stream.runCollect(monitor.subscribeToTraceMessages({})));
    expect(requestedTags).toEqual([[]]);
  });

  // Remote progress has no other path to the client, so one transient failure must not end it.
  it.effect(
    'resubscribes with backoff after the transport fails',
    Effect.fnUntraced(function* ({ expect }) {
      let attempts = 0;
      const monitor = RemoteTraceMonitor.createSwarmRemoteTraceMonitor({
        subscribe: () => {
          attempts++;
          return attempts < 3
            ? Stream.fail('disconnected')
            : Stream.make(broadcast({ pid: 'p1', space: 'SPACE1' }, 'status.update'));
        },
      });

      const fiber = yield* monitor
        .subscribeToTraceMessages({ type: 'status.update' })
        .pipe(Stream.take(1), Stream.runCollect, Effect.forkChild);
      // One step per backoff sleep; each `adjust` lets the retried subscription run up to its next sleep.
      for (let step = 0; step < 10 && attempts < 3; step++) {
        yield* TestClock.adjust('30 seconds');
      }
      const messages = yield* Fiber.join(fiber);

      expect(attempts).toBe(3);
      expect(messages).toHaveLength(1);
    }),
  );

  // The wire payload drops ref meta fields; the envelope tags must restore `meta.trigger` through
  // this seam or downstream cancel addressing silently loses its target (the mailbox-sync cancel bug).
  test('restores meta.trigger from the broadcast envelope tags', async ({ expect }) => {
    const trigger = Ref.fromURI(EID.make({ entityId: 'TRIGGER1' }));
    const monitor = RemoteTraceMonitor.createSwarmRemoteTraceMonitor({
      subscribe: () => Stream.fromIterable([broadcast({ pid: 'p1', space: 'SPACE1', trigger }, 'status.update')]),
    });

    const collected = await EffectEx.runPromise(
      Stream.runCollect(monitor.subscribeToTraceMessages({ type: 'status.update' })),
    );
    const messages = collected;

    expect(messages).toHaveLength(1);
    expect(messages[0].meta.trigger?.uri.toString()).toBe(trigger.uri.toString());
  });
});
