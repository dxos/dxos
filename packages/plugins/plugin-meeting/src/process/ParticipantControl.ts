//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';

import * as Process from '@dxos/compute/Process';
import { Obj } from '@dxos/echo';
import { log } from '@dxos/log';

import { type Meeting } from '#types';

import * as MeetingParticipantProcess from './MeetingParticipantProcess.ts';

/**
 * The process this app started for each meeting, by the meeting's URI, until it is stopped. A start reuses it rather than
 * the manager's listing, whose view of a process on EDGE can lag: one stopped a moment ago still reads as running.
 */
const started = new Map<string, Process.Process<MeetingParticipantProcess.Input>>();

/**
 * The meeting's participant processes the manager lists as not ended, each hydrated with the definition: a listed
 * process on EDGE takes input only once it has one.
 */
const listed = (manager: Process.Manager, meeting: Meeting.Meeting) =>
  manager.list({ key: MeetingParticipantProcess.KEY, target: Obj.getURI(meeting) }).pipe(
    Effect.flatMap((processes) =>
      Effect.forEach(
        processes.filter((process) => !Process.isTerminal(process.state)),
        (process) => process.hydrate(MeetingParticipantProcess.make()),
      ),
    ),
  );

/**
 * Starts listening to the call: the participant process this app started for the meeting if it has not ended, else a
 * new one on EDGE in the meeting's space, or in this host when EDGE cannot run it. `meetingId` is the RealtimeKit meeting
 * of the joined call.
 */
export const start = Effect.fn('ParticipantControl.start')(function* (
  manager: Process.Manager,
  { meeting, meetingId }: { meeting: Meeting.Meeting; meetingId: string },
) {
  const uri = Obj.getURI(meeting);
  const existing = started.get(uri);
  if (existing && !Process.isTerminal(existing.status.state)) {
    yield* existing.submitInput({ _tag: 'listen', meetingId });
    return;
  }

  const space = Obj.getDatabase(meeting)?.spaceId;
  const definition = MeetingParticipantProcess.make();
  const options = {
    name: 'Meeting participant',
    target: uri,
    environment: { space },
    // Detached: the listener outlives whatever started it.
    parentProcessId: undefined,
  };
  const process = yield* (
    space
      ? manager.spawn(definition, { ...options, location: { kind: 'edge', space } })
      : Effect.die(new Error('The meeting is in no space.'))
  ).pipe(
    // A client without EDGE process control, or an EDGE that does not host the process yet, still transcribes the call
    // from this device's own session.
    Effect.catchCause((cause) =>
      Effect.sync(() =>
        log.warn('participant process not started on EDGE; starting it here', { cause: Cause.pretty(cause) }),
      ).pipe(Effect.andThen(manager.spawn(definition, { ...options, location: { kind: 'local' } }))),
    ),
  );
  started.set(uri, process);
  yield* process.submitInput({ _tag: 'listen', meetingId });
});

/**
 * Stops the meeting's participant process, the one this app started or else those the manager lists (another device's
 * start): each closes its stream, so the agent leaves the call.
 */
export const stop = Effect.fn('ParticipantControl.stop')(function* (
  manager: Process.Manager,
  meeting: Meeting.Meeting,
) {
  const uri = Obj.getURI(meeting);
  const own = started.get(uri);
  started.delete(uri);
  for (const process of own ? [own] : yield* listed(manager, meeting)) {
    yield* process.submitInput({ _tag: 'stop' });
  }
});
