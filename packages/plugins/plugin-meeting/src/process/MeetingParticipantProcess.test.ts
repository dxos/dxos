//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Queue from 'effect/Queue';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Stream from 'effect/Stream';
import { expect, test } from 'vitest';

import {
  ProcessManager,
  ProcessOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { IdentityDid } from '@dxos/keys';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import { Meeting } from '#types';

import * as MeetingParticipantProcess from './MeetingParticipantProcess.ts';
import * as ParticipantControl from './ParticipantControl.ts';

const RTK_MEETING = CallsService.MeetingId.make('rtk-meeting');

type Events = Queue.Queue<CallsService.TranscriptEvent, Service.Failure | Cause.Done>;

const makeEvents = () => Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>();

/** A `CallsService` whose transcript the test drives; it records the meeting asked for and when the stream closes. */
const fakeCalls = (events: Events) => {
  const record: { meetingIds: string[]; closed: number } = { meetingIds: [], closed: 0 };
  const client: CallsService.Client = {
    joinRoom: () => Effect.die('unused'),
    findMeeting: () => Effect.die('unused'),
    participants: () => Effect.die('unused'),
    transcript: ({ meetingId }) =>
      Stream.fromQueue(events).pipe(
        Stream.onStart(Effect.sync(() => record.meetingIds.push(meetingId))),
        Stream.ensuring(Effect.sync(() => record.closed++)),
      ),
  };
  return { client, record };
};

const makeLayer = (calls: CallsService.Client) =>
  ProcessOperationInvoker.layer.pipe(
    Layer.provideMerge(UnifiedProcessManager.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(RemoteProcessManager.layerNoop),
    Layer.provideMerge(RemoteTraceMonitor.layerNoop),
    Layer.provide(ServiceBroker.layerRequirements(Database.Service, CallsService.Contract)),
    Layer.provideMerge(
      TestDatabaseLayer({
        types: [Meeting.Meeting, Transcript.Transcript, Transcript.TranscriptEntry, Feed.Feed, Text.Text],
      }),
    ),
    Layer.provide(Layer.succeed(CallsService.Contract, calls)),
    Layer.provide(KeyValueStore.layerMemory),
    Layer.provideMerge(OperationHandlerSet.provide(OperationHandlerSet.empty)),
    Layer.provideMerge(Registry.layer),
    Layer.provide(Trace.layerNoop),
  );

/** A meeting with an empty transcript feed, as the app creates one. */
const createMeeting = Effect.gen(function* () {
  const feed = yield* Database.add(Feed.make());
  const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
  const meeting = yield* Database.add(
    Obj.make(Meeting.Meeting, {
      name: 'Standup',
      participants: [],
      transcript: Ref.make(transcript),
      notes: Ref.make(yield* Database.add(Text.make({ content: '' }))),
      summary: Ref.make(yield* Database.add(Text.make({ content: '' }))),
    }),
  );
  yield* Database.flush();
  return { meeting, feed };
});

const spawn = (meeting: Meeting.Meeting, options?: MeetingParticipantProcess.Options) =>
  Effect.gen(function* () {
    const manager = yield* ProcessManager.Service;
    const handle = yield* manager.spawn(MeetingParticipantProcess.make(options), { target: Obj.getURI(meeting) });
    yield* handle.submitInput({ _tag: 'listen', meetingId: RTK_MEETING });
    return handle;
  });

/** Waits until the process reaches a terminal state. */
const untilEnded = (handle: Process.Process) =>
  Effect.gen(function* () {
    for (let turn = 0; turn < 200; turn++) {
      if (handle.status.exit._tag === 'Some') {
        return handle.status.exit.value;
      }
      yield* Effect.sleep('10 millis');
    }
    return yield* Effect.die(new Error('process did not end'));
  });

const feedEntries = (feed: Feed.Feed) => Feed.query(feed, Filter.type(Transcript.TranscriptEntry)).run;

const segment = (speaker: string, text: string, started: string): CallsService.SpeakerSegment => ({
  speaker,
  text,
  started,
});

const ALICE = IdentityDid.random();
const BOB = IdentityDid.random();

describe('MeetingParticipantProcess', () => {
  it.live('appends each segment once, in arrival order, with its speaker, and each gap', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting, feed } = yield* createMeeting;
        const handle = yield* spawn(meeting);

        yield* Queue.offerAll(events, [
          segment(ALICE, 'hello', '2026-12-09T12:00:00Z'),
          segment(ALICE, 'hello', '2026-12-09T12:00:00Z'),
          { _tag: 'TranscriptGap', from: '2026-12-09T12:00:01Z', to: '2026-12-09T12:00:09Z' },
          segment(BOB, 'hi', '2026-12-09T12:00:10Z'),
          // Same speaker and second as the first line, different words: a different line.
          segment(ALICE, 'again', '2026-12-09T12:00:00Z'),
          // A participant RealtimeKit names with something other than a DID keeps that name.
          segment('Guest', 'hello all', '2026-12-09T12:00:11Z'),
        ]);
        yield* Queue.end(events);
        const exit = yield* untilEnded(handle);

        expect(exit._tag).toBe('Success');
        expect(calls.record.meetingIds).toEqual(['rtk-meeting']);
        const entries = yield* feedEntries(feed);
        const transcript = yield* Database.load(meeting.transcript);
        const at = (time: string) => Date.parse(time) - Transcript.startedAt(transcript);
        expect(entries.map(({ content }) => content)).toMatchObject([
          { text: 'hello', start: at('2026-12-09T12:00:00Z'), speaker: { id: ALICE, actor: { identityDid: ALICE } } },
          { _tag: 'gap', start: at('2026-12-09T12:00:01Z'), end: at('2026-12-09T12:00:09Z') },
          { text: 'hi', speaker: { id: BOB } },
          { text: 'again', speaker: { id: ALICE } },
          { text: 'hello all', speaker: { actor: { name: 'Guest' } } },
        ]);
        // A line is found in the feed by its own id, which is what the agent's reply and annotations name.
        expect(entries.map(({ content }) => 'id' in content && content.id)).toEqual(entries.map(({ id }) => id));
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('stop closes the stream and ends the process', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting, feed } = yield* createMeeting;
        const handle = yield* spawn(meeting);
        yield* Queue.offer(events, segment('did:halo:alice', 'before stop', '2026-12-09T12:00:00Z'));
        for (let turn = 0; turn < 200 && (yield* feedEntries(feed)).length === 0; turn++) {
          yield* Effect.sleep('10 millis');
        }

        yield* handle.submitInput({ _tag: 'stop' });
        const exit = yield* untilEnded(handle);

        expect(exit._tag).toBe('Success');
        expect(calls.record.closed).toBe(1);
        expect(yield* feedEntries(feed)).toHaveLength(1);
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('listens in alarm windows, listening again when a window passes', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting, feed } = yield* createMeeting;
        const handle = yield* spawn(meeting, { listenWindowMs: 100, alarmDelayMs: 10 });
        for (let turn = 0; turn < 200 && calls.record.meetingIds.length < 3; turn++) {
          yield* Effect.sleep('10 millis');
        }

        // Each window closes its stream and the next alarm opens another; the process keeps running.
        expect(calls.record.meetingIds.length).toBeGreaterThanOrEqual(3);
        expect(calls.record.closed).toBeGreaterThanOrEqual(2);
        expect(handle.status.exit._tag).toBe('None');
        expect(handle.alarmDueAt).not.toBeNull();

        // A line spoken in a later window is still written once.
        yield* Queue.offer(events, segment('did:halo:alice', 'later window', '2026-12-09T12:10:00Z'));
        for (let turn = 0; turn < 200 && (yield* feedEntries(feed)).length === 0; turn++) {
          yield* Effect.sleep('10 millis');
        }
        expect(yield* feedEntries(feed)).toHaveLength(1);
        yield* handle.submitInput({ _tag: 'stop' });
        expect((yield* untilEnded(handle))._tag).toBe('Success');
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('a failed transcript fails the process', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const handle = yield* spawn(meeting);
        yield* Queue.fail(
          events,
          new Service.CallError({ cause: new CallsService.CallsError({ message: 'RealtimeKit refused the agent.' }) }),
        );
        const exit = yield* untilEnded(handle);
        expect(exit._tag).toBe('Failure');
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  test('attributes a line to the identity calls-service verified, and a guest to its label', () => {
    expect(MeetingParticipantProcess.toSpeaker(ALICE)).toEqual({ id: ALICE, actor: { identityDid: ALICE } });
    // Apart from the identity that presents it, which may be speaking too.
    expect(MeetingParticipantProcess.toSpeaker(`${ALICE}/Astrid Holm`)).toEqual({
      id: `${ALICE}/Astrid Holm`,
      actor: { name: 'Astrid Holm' },
    });
    expect(MeetingParticipantProcess.toSpeaker('Astrid Holm')).toEqual({
      id: 'Astrid Holm',
      actor: { name: 'Astrid Holm' },
    });
  });

  test('dedupes on speaker, start and text', () => {
    const line = segment('did:halo:alice', 'hello', '2026-12-09T12:00:00Z');
    expect(MeetingParticipantProcess.dedupeKey(line)).toBe(MeetingParticipantProcess.dedupeKey({ ...line }));
    expect(MeetingParticipantProcess.dedupeKey(line)).not.toBe(
      MeetingParticipantProcess.dedupeKey({ ...line, text: 'other' }),
    );
  });
});

describe('ParticipantControl', () => {
  const ROOM = 'echo://room';

  /** The meeting's participant processes, as the app's process manager lists them. */
  const processesOf = (meeting: Meeting.Meeting) =>
    Effect.flatMap(Process.ManagerService, (manager) =>
      manager.list({ key: MeetingParticipantProcess.KEY, target: Obj.getURI(meeting) }),
    );

  it.live('a start on EDGE without calls-service dies and starts nothing in this host', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const manager = yield* Process.ManagerService;
        // No `edge`: a host that cannot reach calls-service.
        const exit = yield* Effect.exit(
          ParticipantControl.start(manager, { roomId: ROOM, meeting, meetingId: RTK_MEETING }),
        );
        expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
        expect(yield* processesOf(meeting)).toHaveLength(0);
        expect(calls.record.meetingIds).toEqual([]);
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('a local start reuses a running process, stop ends it, and a restart spawns anew', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const manager = yield* Process.ManagerService;

        yield* ParticipantControl.start(manager, { roomId: ROOM, meeting, meetingId: RTK_MEETING, location: 'local' });
        yield* ParticipantControl.start(manager, { roomId: ROOM, meeting, meetingId: RTK_MEETING, location: 'local' });
        for (let turn = 0; turn < 200 && calls.record.meetingIds.length === 0; turn++) {
          yield* Effect.sleep('10 millis');
        }
        const started = yield* processesOf(meeting);
        expect(started).toHaveLength(1);
        expect(calls.record.meetingIds).toEqual(['rtk-meeting']);

        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting });
        const handle = yield* manager.attach(started[0].pid);
        expect((yield* untilEnded(handle))._tag).toBe('Success');
        expect(calls.record.closed).toBe(1);

        // Starting again after a stop spawns a fresh process rather than reusing the stopped one.
        yield* ParticipantControl.start(manager, { roomId: ROOM, meeting, meetingId: RTK_MEETING, location: 'local' });
        for (let turn = 0; turn < 200 && calls.record.meetingIds.length < 2; turn++) {
          yield* Effect.sleep('10 millis');
        }
        expect(calls.record.meetingIds).toEqual(['rtk-meeting', 'rtk-meeting']);
        expect((yield* processesOf(meeting)).filter((process) => !Process.isTerminal(process.state))).toHaveLength(1);
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting });
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('starts at the same moment, and one made while it listens, share one listener', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const manager = yield* Process.ManagerService;
        const start = ParticipantControl.start(manager, {
          roomId: ROOM,
          meeting,
          meetingId: RTK_MEETING,
          location: 'local',
        });
        yield* Effect.all([start, start], { concurrency: 'unbounded' });
        for (let turn = 0; turn < 200 && calls.record.meetingIds.length === 0; turn++) {
          yield* Effect.sleep('10 millis');
        }
        yield* start;
        // Past the delay at which a second listen would begin.
        yield* Effect.sleep(MeetingParticipantProcess.ALARM_DELAY_MS + 200);
        expect(yield* processesOf(meeting)).toHaveLength(1);
        expect(calls.record.meetingIds).toEqual(['rtk-meeting']);
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting });
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('a start right after a stop spawns anew rather than reusing the stopping process', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const manager = yield* Process.ManagerService;
        yield* ParticipantControl.start(manager, { roomId: ROOM, meeting, meetingId: RTK_MEETING, location: 'local' });
        for (let turn = 0; turn < 200 && calls.record.meetingIds.length === 0; turn++) {
          yield* Effect.sleep('10 millis');
        }
        const [first] = yield* processesOf(meeting);

        // The first process is still ending when the second start arrives.
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting });
        expect(
          yield* ParticipantControl.start(manager, {
            roomId: ROOM,
            meeting,
            meetingId: RTK_MEETING,
            location: 'local',
          }),
        ).toBe(true);
        for (let turn = 0; turn < 200 && calls.record.meetingIds.length < 2; turn++) {
          yield* Effect.sleep('10 millis');
        }

        expect((yield* untilEnded(yield* manager.attach(first.pid)))._tag).toBe('Success');
        const running = (yield* processesOf(meeting)).filter((process) => !Process.isTerminal(process.state));
        expect(running.map((process) => process.pid)).not.toContain(first.pid);
        expect(running).toHaveLength(1);
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting });
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('a stop while two starts are still on their way wins: nothing listens', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const manager = yield* Process.ManagerService;
        const start = ParticipantControl.start(manager, {
          roomId: ROOM,
          meeting,
          meetingId: RTK_MEETING,
          location: 'local',
        });
        const starting = yield* Effect.all([start, start], { concurrency: 'unbounded' }).pipe(Effect.forkChild);
        yield* Effect.yieldNow;
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting });

        expect(yield* Fiber.join(starting)).toEqual([false, false]);
        yield* Effect.sleep('300 millis');
        expect(calls.record.meetingIds).toEqual([]);
        const running = (yield* processesOf(meeting)).filter((process) => !Process.isTerminal(process.state));
        expect(running).toHaveLength(0);
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );
  /** calls-service's listener, as `ParticipantControl` reaches it: one process per meeting until a stop. */
  const fakeEdgeListener = () => {
    const requests: Array<{ call: 'start' | 'stop'; meeting: string; meetingId?: string }> = [];
    let running: string | undefined;
    let next = 0;
    const edge: ParticipantControl.EdgeListener = {
      start: ({ meeting, meetingId }) =>
        Effect.sync(() => {
          requests.push({ call: 'start', meeting, meetingId });
          running ??= `pid-${++next}`;
          return { pid: running };
        }),
      stop: ({ meeting, meetingId }) =>
        Effect.sync(() => {
          requests.push({ call: 'stop', meeting, ...(meetingId ? { meetingId } : {}) });
          running = undefined;
        }),
    };
    return { edge, requests };
  };

  it.live('a start on EDGE asks calls-service for the listener and spawns nothing in this host', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const manager = yield* Process.ManagerService;
        const { edge, requests } = fakeEdgeListener();
        const uri = Obj.getURI(meeting);

        expect(yield* ParticipantControl.start(manager, { roomId: ROOM, meeting, meetingId: RTK_MEETING, edge })).toBe(
          true,
        );
        expect(yield* ParticipantControl.start(manager, { roomId: ROOM, meeting, meetingId: RTK_MEETING, edge })).toBe(
          true,
        );
        expect(requests).toEqual([
          { call: 'start', meeting: uri, meetingId: RTK_MEETING },
          { call: 'start', meeting: uri, meetingId: RTK_MEETING },
        ]);
        expect(yield* processesOf(meeting)).toHaveLength(0);

        // The stop names the call the listener was started for.
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting, edge });
        expect(requests.at(-1)).toEqual({ call: 'stop', meeting: uri, meetingId: RTK_MEETING });

        // With no listener of this app's for the room, the stop still reaches calls-service: another device's listener.
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting, edge });
        expect(requests.at(-1)).toEqual({ call: 'stop', meeting: uri });
        expect(calls.record.meetingIds).toEqual([]);
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );

  it.live('a stop on EDGE while the start is on its way undoes the start', () =>
    Effect.gen(function* () {
      const events = yield* makeEvents();
      const calls = fakeCalls(events);
      yield* Effect.gen(function* () {
        const { meeting } = yield* createMeeting;
        const manager = yield* Process.ManagerService;
        const { edge, requests } = fakeEdgeListener();
        const slowEdge: ParticipantControl.EdgeListener = {
          ...edge,
          start: (request) => Effect.sleep('50 millis').pipe(Effect.andThen(edge.start(request))),
        };
        const starting = yield* ParticipantControl.start(manager, {
          roomId: ROOM,
          meeting,
          meetingId: RTK_MEETING,
          edge: slowEdge,
        }).pipe(Effect.forkChild);
        yield* Effect.yieldNow;
        yield* ParticipantControl.stop(manager, { roomId: ROOM, meeting, edge: slowEdge });

        expect(yield* Fiber.join(starting)).toBe(false);
        expect(requests.map(({ call }) => call)).toEqual(['stop', 'start', 'stop']);
      }).pipe(Effect.provide(makeLayer(calls.client)));
    }),
  );
});
