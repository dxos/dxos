//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Semaphore from 'effect/Semaphore';

import * as Process from '@dxos/compute/Process';
import { Annotation, Obj } from '@dxos/echo';
import { type SpaceId, type URI } from '@dxos/keys';
import { log } from '@dxos/log';
import type * as CallsService from '@dxos/plugin-calls/CallsService';

import { type Meeting } from '#types';

import * as MeetingParticipantProcess from './MeetingParticipantProcess.ts';

/** Where a new participant process runs: on EDGE in the meeting's space, or in this host. */
export type Location = 'edge' | 'local';

/**
 * The meeting's listener on EDGE, which calls-service starts and stops: it spawns the Meeting object's one participant
 * process in the call's space, or reuses the running one, so every device that starts it reaches the same process.
 */
export type EdgeListener = {
  start: (request: {
    meeting: URI.URI;
    meetingId: CallsService.MeetingId;
  }) => Effect.Effect<{ pid: string }, CallsService.CallsError>;
  /** `meetingId` is the call the listener was started for, when this app started it. */
  stop: (request: {
    meeting: URI.URI;
    meetingId?: CallsService.MeetingId;
  }) => Effect.Effect<void, CallsService.CallsError>;
};

/** The listener this app started for a call, by the call's room, so a Stop reaches it whatever meeting is selected now. */
type Listener = {
  meeting: URI.URI;
  space?: SpaceId;
  location: Location;
  /** The RealtimeKit meeting it was started for. */
  meetingId: CallsService.MeetingId;
  /** The local process; a listener on EDGE is calls-service's to find. */
  process?: Process.Process<MeetingParticipantProcess.Input>;
  /** Shared by the room's starts since its last Stop, so a Stop reaches every one still on its way. */
  run: { cancelled: boolean };
};

const listeners = new Map<string, Listener>();

/** Local processes this app has sent `stop`: one keeps running until it notices, and a start meanwhile must not reuse it. */
const stopping = new Set<string>();

/** One local start at a time, so two at the same moment cannot each find no process and spawn one. */
const localStarts = Semaphore.makeUnsafe(1);

/**
 * The meeting's participant processes the manager lists as not ended, each hydrated with the definition, so a listed
 * process takes input.
 */
const listed = (manager: Process.Manager, meeting: URI.URI, space?: SpaceId) =>
  manager.list({ key: MeetingParticipantProcess.KEY, target: meeting, ...(space ? { space } : {}) }).pipe(
    Effect.flatMap((processes) =>
      Effect.forEach(
        processes.filter((process) => !Process.isTerminal(process.state)),
        (process) => process.hydrate(MeetingParticipantProcess.make()),
      ),
    ),
  );

/** The processes to reach, each once: `known` first, then those listed. */
const union = (
  known: Process.Process<MeetingParticipantProcess.Input> | undefined,
  found: readonly Process.Process<MeetingParticipantProcess.Input>[],
) => [...new Map([...(known ? [known] : []), ...found].map((process) => [process.pid, process])).values()];

/** Submits `input`, reporting a refusal (a process that has ended) instead of failing. */
const submit = (process: Process.Process<MeetingParticipantProcess.Input>, input: MeetingParticipantProcess.Input) =>
  process.submitInput(input).pipe(
    Effect.as(true),
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.failCause(cause)
        : Effect.sync(() => {
            log.info('participant process refused input', { pid: process.pid, input: input._tag });
            return false;
          }),
    ),
  );

/** A new participant process in this host. */
const spawnLocal = (manager: Process.Manager, meeting: URI.URI, space: SpaceId | undefined) =>
  manager.spawn(MeetingParticipantProcess.make(), {
    name: 'Meeting participant',
    target: meeting,
    environment: { space },
    // Detached: the listener outlives whatever started it.
    parentProcessId: undefined,
    location: { kind: 'local' },
    // Marks the session as local, so a client does not mistake it for the one on EDGE.
    annotations: Annotation.buildDictionary((dictionary) =>
      Annotation.setDictionary(dictionary, MeetingParticipantProcess.LocalAnnotation, true),
    ),
  });

const requireEdge = (edge: EdgeListener | undefined) =>
  edge
    ? Effect.succeed(edge)
    : Effect.die(new Error('This host cannot reach calls-service to start a listener on EDGE.'));

/** Tells the meeting's local process to listen, spawning one when none runs; see {@link start}. */
const startLocal = Effect.fnUntraced(function* (
  manager: Process.Manager,
  {
    roomId,
    meeting: uri,
    space,
    meetingId,
    listener,
    previous,
  }: {
    roomId: string;
    meeting: URI.URI;
    space?: SpaceId;
    meetingId: CallsService.MeetingId;
    listener: Listener;
    previous?: Listener;
  },
) {
  // The tracked process only for the same meeting: a process writes to the feed of the meeting it was started for.
  const tracked =
    previous?.meeting === uri && previous.process && !Process.isTerminal(previous.process.status.state)
      ? previous.process
      : undefined;
  const running = union(tracked, yield* listed(manager, uri, space)).filter((process) => !stopping.has(process.pid));
  for (const process of running) {
    // A Stop that arrived while this start looked processes up wins: nothing is told to listen.
    if (listener.run.cancelled) {
      return false;
    }
    if (yield* submit(process, { _tag: 'listen', meetingId })) {
      listener.process = process;
      break;
    }
  }
  if (!listener.process) {
    const process = yield* spawnLocal(manager, uri, space);
    // A Stop during the spawn: the new process is stopped before it is ever told to listen.
    if (listener.run.cancelled) {
      stopping.add(process.pid);
      yield* submit(process, { _tag: 'stop' });
      return false;
    }
    listener.process = process;
    if (!(yield* submit(process, { _tag: 'listen', meetingId }))) {
      log.warn('the new participant process refused to listen', { roomId, pid: process.pid });
      return false;
    }
  }

  if (listener.run.cancelled) {
    yield* submit(listener.process, { _tag: 'stop' });
    return false;
  }
  return true;
});

/**
 * Starts listening to the call in `roomId` (`meetingId` is the RealtimeKit meeting of the joined call). On EDGE (the
 * default), calls-service starts the meeting's one listener or reuses the running one, another device's included; dies
 * when this host has no `edge`. Locally, a participant process already running for the meeting is told to listen, else
 * a new one is spawned. Returns whether the listener is still wanted: a Stop that arrived meanwhile stops what this
 * start started.
 */
export const start = Effect.fn('ParticipantControl.start')(function* (
  manager: Process.Manager,
  {
    roomId,
    meeting,
    meetingId,
    location = 'edge',
    edge,
  }: {
    roomId: string;
    meeting: Meeting.Meeting;
    meetingId: CallsService.MeetingId;
    location?: Location;
    edge?: EdgeListener;
  },
) {
  const uri = Obj.getURI(meeting);
  const space = Obj.getDatabase(meeting)?.spaceId;
  const previous = listeners.get(roomId);
  // Registered before anything is started, so a Stop meanwhile finds it.
  const listener: Listener = { meeting: uri, space, location, meetingId, run: previous?.run ?? { cancelled: false } };
  listeners.set(roomId, listener);

  if (location === 'edge') {
    const listening = yield* requireEdge(edge);
    yield* listening.start({ meeting: uri, meetingId });
    // A Stop that reached calls-service before this start did stopped nothing, so the start is undone here.
    if (listener.run.cancelled) {
      yield* listening.stop({ meeting: uri, meetingId });
      return false;
    }
    return true;
  }

  return yield* startLocal(manager, { roomId, meeting: uri, space, meetingId, listener, previous }).pipe(
    localStarts.withPermits(1),
  );
});

/**
 * Stops the call's listener: the one this app started for `roomId`, wherever its meeting is now, and any other device's
 * for that meeting. On EDGE calls-service stops every running participant process of the meeting; locally each listed
 * one is told to stop. Each closes its stream, so the agent leaves the call. `location` applies when this app started
 * no listener for the room.
 */
export const stop = Effect.fn('ParticipantControl.stop')(function* (
  manager: Process.Manager,
  {
    roomId,
    meeting,
    location = 'edge',
    edge,
  }: { roomId: string; meeting?: Meeting.Meeting; location?: Location; edge?: EdgeListener },
) {
  const listener = listeners.get(roomId);
  listeners.delete(roomId);
  if (listener) {
    listener.run.cancelled = true;
  }
  const uri = listener?.meeting ?? (meeting && Obj.getURI(meeting));
  if (!uri) {
    return;
  }
  if ((listener?.location ?? location) === 'edge') {
    const listening = yield* requireEdge(edge);
    yield* listening.stop({ meeting: uri, ...(listener ? { meetingId: listener.meetingId } : {}) });
    return;
  }
  const space = listener?.space ?? (meeting && Obj.getDatabase(meeting)?.spaceId);
  for (const process of union(listener?.process, yield* listed(manager, uri, space))) {
    stopping.add(process.pid);
    yield* submit(process, { _tag: 'stop' });
  }
});
