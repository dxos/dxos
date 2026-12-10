//
// Copyright 2026 DXOS.org
//

import { it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import * as TestClock from 'effect/testing/TestClock';
import { describe, expect } from 'vitest';

import * as Service from '@dxos/compute/Service';

import { CallsService } from '#types';

import {
  AgentConnectError,
  type AgentSocketConnect,
  type AgentSocketHandlers,
  CLOSE_LEAVE,
  CLOSE_RESUMABLE,
  type EdgeCallsBackend,
  makeEdgeCallsService,
} from './edge-calls-service.ts';

const ALICE: CallsService.Participant = {
  identity: 'did:halo:alice',
  device: 'alice-device',
  host: false,
  hidden: false,
  audio: true,
  video: false,
  screenshare: false,
};
const AGENT: CallsService.Participant = { ...ALICE, identity: 'did:halo:agent', device: 'agent', hidden: true };

type FakeConnection = {
  url: URL;
  token: string;
  handlers: AgentSocketHandlers;
  sent: { name: string; request_id: string }[];
  closed?: { code: number; reason?: string };
};

/** RealtimeKit's agent endpoint, driven by the test: it accepts or refuses each upgrade and pushes messages. */
const fakeRealtimeKit = () => {
  const connections: FakeConnection[] = [];
  /** The HTTP status to refuse an upgrade with, or nothing to accept it. */
  const policy: { refuse: (url: URL) => number | undefined } = { refuse: () => undefined };
  const connect: AgentSocketConnect = ({ url, token }, handlers) =>
    Effect.suspend(() => {
      const status = policy.refuse(new URL(url));
      if (status !== undefined) {
        return Effect.fail(new AgentConnectError({ context: { status } }));
      }
      const connection: FakeConnection = { url: new URL(url), token, handlers, sent: [] };
      connections.push(connection);
      return Effect.succeed({
        send: (text: string) => connection.sent.push(JSON.parse(text)),
        close: (code: number, reason?: string) => {
          connection.closed = { code, reason };
        },
      });
    });

  const current = (): FakeConnection => {
    const connection = connections.at(-1);
    if (!connection) {
      throw new Error('no connection');
    }
    return connection;
  };

  const push = (name: string, data: unknown, connection = current()) =>
    connection.handlers.onMessage(JSON.stringify({ category: 'message', name, data }));

  /** Starts the session and answers the listener's `connection.get` with `connectionId`. */
  const start = (connectionId: string) =>
    Effect.gen(function* () {
      const connection = current();
      push('session.started', { session: { id: 'session-1', meeting_id: 'meeting-1' } });
      yield* until(() => connection.sent.some((request) => request.name === 'connection.get'));
      const request = connection.sent.find((sent) => sent.name === 'connection.get');
      connection.handlers.onMessage(
        JSON.stringify({
          category: 'result',
          request_id: request?.request_id,
          data: { connection: { id: connectionId } },
        }),
      );
    });

  const say = (speaker: string, text: string, { final = true, started = '2026-12-09T12:00:00Z' } = {}) =>
    push('transcript.received', {
      text,
      is_final: final,
      started_at: started,
      ended_at: '2026-12-09T12:00:02Z',
      speaker: { participant_id: `${speaker}-participant`, custom_participant_id: 'device', display_name: speaker },
    });

  const presence = (name: 'participant.join' | 'participant.leave', participant: CallsService.Participant) =>
    push(name, {
      participant: {
        peer_id: `${participant.identity}-peer`,
        participant_id: `${participant.identity}-participant`,
        custom_participant_id: participant.device,
        display_name: participant.identity,
      },
    });

  return { connections, policy, connect, current, push, start, say, presence };
};

/** Yields until `condition` holds; the listener runs on the same scheduler, so a bounded spin is enough. */
const until = (condition: () => boolean) =>
  Effect.gen(function* () {
    for (let turn = 0; turn < 1_000; turn++) {
      if (condition()) {
        return;
      }
      yield* Effect.yieldNow;
    }
    return yield* Effect.die(new Error('condition not reached'));
  });

const backendWith = (overrides: Partial<EdgeCallsBackend> = {}): EdgeCallsBackend => ({
  findMeeting: () => Effect.succeed('meeting-1'),
  participants: () => Effect.succeed([ALICE, AGENT]),
  grantAgent: () =>
    Effect.succeed({ token: 'agent-token', participantId: 'agent-participant', customParticipantId: 'agent' }),
  ...overrides,
});

const collect = (service: CallsService.Client) =>
  Stream.runCollect(service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') })).pipe(Effect.forkChild);

describe('EDGE CallsService', () => {
  it.effect('joinRoom fails with NotSupported', () =>
    Effect.gen(function* () {
      const service = makeEdgeCallsService({ backend: backendWith(), connect: fakeRealtimeKit().connect });
      const error = yield* Effect.flip(
        service.joinRoom({ roomId: CallsService.RoomId.make('echo:/room'), deviceKey: 'device' }),
      );
      expect(error).toBeInstanceOf(Service.CallError);
      expect(error.cause).toBeInstanceOf(CallsService.NotSupportedError);
    }),
  );

  it.effect('connects with the agent token, subscribes, and yields final segments attributed to the DID', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const service = makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect });
      const fiber = yield* Stream.runCollect(
        service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') }).pipe(Stream.take(2)),
      ).pipe(Effect.forkChild);
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      rtk.say('did:halo:alice', 'hel', { final: false });
      rtk.say('did:halo:alice', ' hello ');
      rtk.say('did:halo:bob', 'hi');
      const segments = yield* Fiber.join(fiber);

      expect(rtk.connections[0].token).toBe('agent-token');
      expect(rtk.connections[0].url.searchParams.get('subscriptions')).toBe('transcript,participant');
      expect(segments).toEqual([
        { speaker: 'did:halo:alice', text: 'hello', started: '2026-12-09T12:00:00Z', ended: '2026-12-09T12:00:02Z' },
        { speaker: 'did:halo:bob', text: 'hi', started: '2026-12-09T12:00:00Z', ended: '2026-12-09T12:00:02Z' },
      ]);
      // The consumer stopped reading, as a process's window ends: the socket closes resumably for the next listener.
      expect(rtk.connections[0].closed?.code).toBe(CLOSE_RESUMABLE);
    }),
  );

  it.effect(
    'the next listener of the meeting resumes the parked socket within the grace period, with no new grant',
    () =>
      Effect.gen(function* () {
        const rtk = fakeRealtimeKit();
        let grants = 0;
        const backend = backendWith({
          grantAgent: () =>
            Effect.sync(() => {
              grants++;
              return { token: 'agent-token', participantId: 'agent-participant', customParticipantId: 'agent' };
            }),
        });
        const service = makeEdgeCallsService({ backend, connect: rtk.connect });
        const first = yield* Stream.runCollect(
          service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') }).pipe(Stream.take(1)),
        ).pipe(Effect.forkChild);
        yield* until(() => rtk.connections.length === 1);
        yield* rtk.start('conn-1');
        rtk.say('did:halo:alice', 'first window');
        yield* Fiber.join(first);

        const second = yield* Stream.runCollect(
          service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') }).pipe(Stream.take(1)),
        ).pipe(Effect.forkChild);
        yield* until(() => rtk.connections.length === 2);
        rtk.say('did:halo:alice', 'second window');

        expect(yield* Fiber.join(second)).toMatchObject([{ text: 'second window' }]);
        expect(rtk.connections[1].url.searchParams.get('connection_id')).toBe('conn-1');
        expect(grants).toBe(1);
      }),
  );

  it.effect('the next listener connects afresh with a gap from the last signal when the parked socket expired', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const service = makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect });
      const first = yield* Stream.runCollect(
        service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') }).pipe(Stream.take(1)),
      ).pipe(Effect.forkChild);
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      rtk.say('did:halo:alice', 'first window');
      yield* Fiber.join(first);
      yield* TestClock.adjust('10 seconds');

      const second = yield* Stream.runCollect(
        service.transcript({ meetingId: CallsService.MeetingId.make('meeting-1') }).pipe(Stream.take(2)),
      ).pipe(Effect.forkChild);
      yield* until(() => rtk.connections.length === 2);
      expect(rtk.current().url.searchParams.has('connection_id')).toBe(false);
      yield* rtk.start('conn-2');
      rtk.say('did:halo:alice', 'second window');

      const events = yield* Fiber.join(second);
      expect(events).toMatchObject([{ _tag: 'TranscriptGap' }, { text: 'second window' }]);
      const [gap] = events;
      if (CallsService.isTranscriptGap(gap)) {
        expect(Date.parse(gap.to) - Date.parse(gap.from)).toBeGreaterThanOrEqual(10_000);
      }
    }),
  );

  it.effect('a join under the agent id is the agent, not a human', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const fiber = yield* collect(makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      // Another agent joins under the agent's custom id with a different participant id; Alice then leaves.
      rtk.presence('participant.join', { ...AGENT, identity: 'did:halo:other-agent' });
      rtk.presence('participant.leave', ALICE);

      expect(yield* Fiber.join(fiber)).toEqual([]);
      expect(rtk.current().closed?.code).toBe(CLOSE_LEAVE);
    }),
  );

  it.effect('subscribes before it reads the roster, so a leave while the roster is read ends the stream', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const rosterRequested = yield* Deferred.make<void>();
      const roster = yield* Deferred.make<readonly CallsService.Participant[]>();
      const backend = backendWith({
        participants: () => Deferred.succeed(rosterRequested, undefined).pipe(Effect.andThen(Deferred.await(roster))),
      });
      const fiber = yield* collect(makeEdgeCallsService({ backend, connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      expect(yield* Deferred.isDone(rosterRequested)).toBe(false);

      yield* rtk.start('conn-1');
      yield* Deferred.await(rosterRequested);
      // Alice leaves after the socket subscribed but before the (stale) roster answers.
      rtk.presence('participant.leave', ALICE);
      yield* Deferred.succeed(roster, [ALICE, AGENT]);

      expect(yield* Fiber.join(fiber)).toEqual([]);
      expect(rtk.current().closed?.code).toBe(CLOSE_LEAVE);
    }),
  );

  it.effect('closes with 1000 and completes when no human is in the call', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const backend = backendWith({ participants: () => Effect.succeed([AGENT]) });
      const fiber = yield* collect(makeEdgeCallsService({ backend, connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');

      expect(yield* Fiber.join(fiber)).toEqual([]);
      expect(rtk.current().closed?.code).toBe(CLOSE_LEAVE);
    }),
  );

  it.effect('closes with 1000 and completes when the last human leaves', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const fiber = yield* collect(makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      rtk.say('did:halo:alice', 'bye');
      rtk.presence('participant.leave', ALICE);

      expect(yield* Fiber.join(fiber)).toMatchObject([{ text: 'bye' }]);
      expect(rtk.current().closed?.code).toBe(CLOSE_LEAVE);
    }),
  );

  it.effect('a join queued while an empty roster is read keeps the listener', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const rosterRequested = yield* Deferred.make<void>();
      const roster = yield* Deferred.make<readonly CallsService.Participant[]>();
      const backend = backendWith({
        participants: () => Deferred.succeed(rosterRequested, undefined).pipe(Effect.andThen(Deferred.await(roster))),
      });
      const fiber = yield* Stream.runCollect(
        makeEdgeCallsService({ backend, connect: rtk.connect })
          .transcript({ meetingId: CallsService.MeetingId.make('meeting-1') })
          .pipe(Stream.take(1)),
      ).pipe(Effect.forkChild);
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      yield* Deferred.await(rosterRequested);
      // Alice joins after the socket subscribed but before the (stale, empty) roster answers.
      rtk.presence('participant.join', ALICE);
      yield* Deferred.succeed(roster, [AGENT]);
      rtk.say('did:halo:alice', 'still here');

      expect(yield* Fiber.join(fiber)).toMatchObject([{ text: 'still here' }]);
    }),
  );

  it.effect('fails when RealtimeKit refuses the agent with a close before the session starts', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const fiber = yield* collect(makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      rtk.current().handlers.onClose(4403, 'forbidden');

      const exit = yield* Fiber.await(fiber);
      expect(Exit.isFailure(exit)).toBe(true);
      expect(rtk.connections).toHaveLength(1);
    }),
  );

  it.effect('completes on session.ended', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const fiber = yield* collect(makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      rtk.push('session.ended', { reason: 'host_ended_meeting' });

      expect(yield* Fiber.join(fiber)).toEqual([]);
      expect(rtk.current().closed?.code).toBe(CLOSE_LEAVE);
    }),
  );

  it.effect('fails and closes with 1000 when the roster read fails', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const backend = backendWith({
        participants: () =>
          Effect.fail(new Service.CallError({ cause: new CallsService.CallsError({ message: 'roster failed' }) })),
      });
      const fiber = yield* collect(makeEdgeCallsService({ backend, connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');

      const exit = yield* Fiber.await(fiber);
      expect(Exit.isFailure(exit)).toBe(true);
      expect(rtk.current().closed?.code).toBe(CLOSE_LEAVE);
    }),
  );

  it.effect('fails when calls-service refuses the agent, without connecting', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const backend = backendWith({
        grantAgent: () =>
          Effect.fail(new Service.CallError({ cause: new CallsService.NotAllowedError({ message: 'other space' }) })),
      });
      const exit = yield* Fiber.await(yield* collect(makeEdgeCallsService({ backend, connect: rtk.connect })));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(rtk.connections).toHaveLength(0);
    }),
  );

  it.effect('resumes a dropped socket with its connection_id within the grace period, with no gap', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const fiber = yield* Stream.runCollect(
        makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect })
          .transcript({ meetingId: CallsService.MeetingId.make('meeting-1') })
          .pipe(Stream.take(2)),
      ).pipe(Effect.forkChild);
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      rtk.say('did:halo:alice', 'before');
      const dropped = rtk.current();
      dropped.handlers.onClose(1006, 'abnormal');
      yield* until(() => rtk.connections.length === 2);
      rtk.say('did:halo:alice', 'after');

      expect(yield* Fiber.join(fiber)).toMatchObject([{ text: 'before' }, { text: 'after' }]);
      expect(rtk.connections[1].url.searchParams.get('connection_id')).toBe('conn-1');
      // A resumable drop is never closed with 1000, which would make the agent leave.
      expect(dropped.closed?.code).not.toBe(CLOSE_LEAVE);
    }),
  );

  it.effect('reconnects when a ping goes unanswered for 2 s, inside the grace period', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      yield* collect(makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');

      yield* TestClock.adjust('3 seconds');
      yield* until(() => rtk.current().sent.some((request) => request.name === 'connection.ping'));
      yield* TestClock.adjust('2 seconds');
      yield* until(() => rtk.connections.length === 2);

      expect(rtk.connections[0].closed?.code).not.toBe(CLOSE_LEAVE);
      expect(rtk.connections[1].url.searchParams.get('connection_id')).toBe('conn-1');
    }),
  );

  it.effect('after the grace period, connects afresh and yields a gap in arrival order', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      const fiber = yield* Stream.runCollect(
        makeEdgeCallsService({ backend: backendWith(), connect: rtk.connect })
          .transcript({ meetingId: CallsService.MeetingId.make('meeting-1') })
          .pipe(Stream.take(3)),
      ).pipe(Effect.forkChild);
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');
      rtk.say('did:halo:alice', 'before');

      // Every resume is refused, so the grace period passes.
      rtk.policy.refuse = (url) => (url.searchParams.has('connection_id') ? 503 : undefined);
      rtk.current().handlers.onClose(1006, 'abnormal');
      for (let step = 0; step < 12 && rtk.connections.length === 1; step++) {
        yield* TestClock.adjust('500 millis');
      }
      yield* until(() => rtk.connections.length === 2);
      const fresh = rtk.current();
      expect(fresh.url.searchParams.has('connection_id')).toBe(false);
      yield* rtk.start('conn-2');
      rtk.say('did:halo:alice', 'after');

      const events = yield* Fiber.join(fiber);
      expect(events).toMatchObject([{ text: 'before' }, { _tag: 'TranscriptGap' }, { text: 'after' }]);
      const [, gap] = events;
      expect(CallsService.isTranscriptGap(gap)).toBe(true);
      if (CallsService.isTranscriptGap(gap)) {
        expect(Date.parse(gap.to) - Date.parse(gap.from)).toBeGreaterThanOrEqual(5_000);
      }
    }),
  );

  it.effect('after the grace period, completes without a gap when no human remains', () =>
    Effect.gen(function* () {
      const rtk = fakeRealtimeKit();
      let rosterReads = 0;
      const backend = backendWith({
        participants: () => Effect.sync(() => (rosterReads++ === 0 ? [ALICE, AGENT] : [AGENT])),
      });
      const fiber = yield* collect(makeEdgeCallsService({ backend, connect: rtk.connect }));
      yield* until(() => rtk.connections.length === 1);
      yield* rtk.start('conn-1');

      rtk.policy.refuse = (url) => (url.searchParams.has('connection_id') ? 404 : undefined);
      rtk.current().handlers.onClose(1006, 'abnormal');
      yield* TestClock.adjust('500 millis');
      yield* until(() => rtk.connections.length === 2);
      yield* rtk.start('conn-2');

      expect(yield* Fiber.join(fiber)).toEqual([]);
      expect(rtk.current().closed?.code).toBe(CLOSE_LEAVE);
    }),
  );
});
