//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';

import * as Process from '@dxos/compute/Process';
import { Obj } from '@dxos/echo';
import { type SpaceId, type URI } from '@dxos/keys';
import { log } from '@dxos/log';
import type * as CallsService from '@dxos/plugin-calls/CallsService';

import { type Meeting } from '#types';

import * as MeetingParticipantProcess from './MeetingParticipantProcess.ts';

/** How long a start waits for EDGE to accept or refuse its queued spawn before it trusts the spawn. */
const SPAWN_ACCEPT_TIMEOUT = Duration.seconds(5);
const SPAWN_ACCEPT_POLL = Duration.millis(250);

/** The listener this app started for a call, by the call's room, so a Stop reaches it whatever meeting is selected now. */
type Listener = {
  meeting: URI.URI;
  space?: SpaceId;
  process?: Process.Process<MeetingParticipantProcess.Input>;
  /** Set by a Stop that arrived while the start was still spawning, so the start stops what it spawned. */
  cancelled: boolean;
};

const listeners = new Map<string, Listener>();

/**
 * Processes this app has sent `stop`: one keeps running until its alarm notices, and a start meanwhile must not reuse it.
 * A Stop from another device is not seen here; the process then ignores the `listen`.
 */
const stopping = new Set<string>();

/**
 * The meeting's participant processes the manager lists as not ended, each hydrated with the definition: a listed
 * process on EDGE takes input only once it has one. Naming the space makes the manager re-read EDGE rather than its
 * cache, so a process another device started is found.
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

/**
 * Whether EDGE accepted a spawn: the queued spawn returns before the host answers, and a refusal, such as an EDGE that
 * does not host the process, shows only later as a failed process. A spawn the host has not taken in time counts as
 * refused: an EDGE that keeps failing the request never answers at all.
 */
const accepted = (manager: Process.Manager, process: Process.Process, space: SpaceId) =>
  Effect.gen(function* () {
    const deadline = Date.now() + Duration.toMillis(SPAWN_ACCEPT_TIMEOUT);
    while (Date.now() < deadline) {
      // Attaching by the queued pid reads the host's status once the host has taken it under a pid of its own.
      const state = yield* manager.attach(process.pid, { location: { kind: 'edge', space } }).pipe(
        Effect.map((attached) => attached.status.state),
        Effect.catchCause(() => Effect.succeed(Process.State.STARTING)),
      );
      if (state === Process.State.FAILED) {
        return false;
      }
      if (state !== Process.State.STARTING) {
        return true;
      }
      yield* Effect.sleep(SPAWN_ACCEPT_POLL);
    }
    return false;
  });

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

/** A new participant process on EDGE in the meeting's space, or in this host when EDGE cannot run it or `local` is set. */
const spawn = (manager: Process.Manager, meeting: URI.URI, space: SpaceId | undefined, local = false) =>
  Effect.gen(function* () {
    const definition = MeetingParticipantProcess.make();
    const options = {
      name: 'Meeting participant',
      target: meeting,
      environment: { space },
      // Detached: the listener outlives whatever started it.
      parentProcessId: undefined,
    };
    const here = manager.spawn(definition, { ...options, location: { kind: 'local' } });
    if (!space || local) {
      return yield* here;
    }
    const onEdge = yield* manager.spawn(definition, { ...options, location: { kind: 'edge', space } }).pipe(
      Effect.flatMap((process) =>
        accepted(manager, process, space).pipe(
          // A spawn not yet delivered is dropped from the queue rather than left to start later beside the tab's.
          Effect.flatMap((ok) => (ok ? Effect.succeed(process) : process.terminate().pipe(Effect.as(undefined)))),
        ),
      ),
      // A client without EDGE process control still transcribes the call from this device's own session; a cancelled
      // start spawns nothing more.
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.failCause(cause)
          : Effect.sync(() => {
              log.warn('participant process not started on EDGE', { cause: Cause.pretty(cause) });
              return undefined;
            }),
      ),
    );
    if (onEdge) {
      return onEdge;
    }
    log.warn('starting the participant process here');
    return yield* here;
  });

/**
 * Starts listening to the call in `roomId`: a participant process already running for the meeting, this app's or
 * another device's, else a new one on EDGE in the meeting's space, or in this host when EDGE cannot run it.
 * `meetingId` is the RealtimeKit meeting of the joined call; `here` spawns a new process in this host without trying
 * EDGE. Returns whether the listener is still wanted: a Stop that arrived meanwhile stops what this start spawned.
 */
export const start = Effect.fn('ParticipantControl.start')(function* (
  manager: Process.Manager,
  {
    roomId,
    meeting,
    meetingId,
    here = false,
  }: { roomId: string; meeting: Meeting.Meeting; meetingId: CallsService.MeetingId; here?: boolean },
) {
  const uri = Obj.getURI(meeting);
  const space = Obj.getDatabase(meeting)?.spaceId;
  const previous = listeners.get(roomId);
  // Registered before anything is spawned, so a Stop during the spawn finds it.
  const listener: Listener = { meeting: uri, space, cancelled: false };
  listeners.set(roomId, listener);

  // The tracked process only for the same meeting: a process writes to the feed of the meeting it was started for.
  const tracked =
    previous?.meeting === uri && previous.process && !Process.isTerminal(previous.process.status.state)
      ? previous.process
      : undefined;
  const running = union(tracked, yield* listed(manager, uri, space)).filter((process) => !stopping.has(process.pid));
  for (const process of running) {
    // A Stop that arrived while this start looked processes up wins: nothing is told to listen.
    if (listener.cancelled) {
      return false;
    }
    if (yield* submit(process, { _tag: 'listen', meetingId })) {
      listener.process = process;
      break;
    }
  }
  if (!listener.process) {
    let process = yield* spawn(manager, uri, space, here);
    // A Stop during the spawn: the new process is stopped before it is ever told to listen.
    if (listener.cancelled) {
      stopping.add(process.pid);
      yield* submit(process, { _tag: 'stop' });
      return false;
    }
    // EDGE can still refuse the process after the spawn looked accepted; the tab's own process takes over then.
    if (!(yield* submit(process, { _tag: 'listen', meetingId }))) {
      yield* process.terminate();
      process = yield* spawn(manager, uri, space, true);
      if (!(yield* submit(process, { _tag: 'listen', meetingId }))) {
        listener.process = process;
        return false;
      }
    }
    listener.process = process;
  }

  if (listener.cancelled) {
    yield* submit(listener.process, { _tag: 'stop' });
    return false;
  }
  return true;
});

/**
 * Stops the call's participant processes: the one this app started for `roomId`, wherever its meeting is now, and every
 * running one listed for that meeting, such as another device's. Each closes its stream, so the agent leaves the call.
 */
export const stop = Effect.fn('ParticipantControl.stop')(function* (
  manager: Process.Manager,
  { roomId, meeting }: { roomId: string; meeting?: Meeting.Meeting },
) {
  const listener = listeners.get(roomId);
  listeners.delete(roomId);
  if (listener) {
    listener.cancelled = true;
  }
  const uri = listener?.meeting ?? (meeting && Obj.getURI(meeting));
  if (!uri) {
    return;
  }
  const space = listener?.space ?? (meeting && Obj.getDatabase(meeting)?.spaceId);
  for (const process of union(listener?.process, yield* listed(manager, uri, space))) {
    stopping.add(process.pid);
    yield* submit(process, { _tag: 'stop' });
  }
});
