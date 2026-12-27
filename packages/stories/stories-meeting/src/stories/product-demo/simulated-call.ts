//
// Copyright 2026 DXOS.org
//

import type * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Queue from 'effect/Queue';
import * as Stream from 'effect/Stream';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import type * as CallManager from '@dxos/plugin-calls/CallManager';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import * as ParticipantControl from '@dxos/plugin-meeting/ParticipantControl';

import { type DemoCall, type Scene, stopListening } from './call.ts';
import { SILENT, makeCast } from './cast.ts';
import type * as FakeSpeakerProcess from './FakeSpeakerProcess.ts';
import { AGENT_NAME, PEOPLE, type Script } from './script.ts';

/** The call the participant process listens to; no RealtimeKit meeting is behind it. */
const CALL_ID = CallsService.MeetingId.make('product-demo');

/** The call's transcription: `said` offers each line here, and the participant process reads it as RealtimeKit's segments. */
const segments = Effect.runSync(Queue.unbounded<CallsService.TranscriptEvent, Service.Failure | Cause.Done>());

const scriptedCalls: CallsService.Client = {
  joinRoom: () => Effect.die('The simulated call has no room to join.'),
  findMeeting: () => Effect.succeed(CALL_ID),
  participants: () => Effect.succeed([]),
  transcript: () => Stream.fromQueue(segments),
};

/**
 * The service boundary of the simulated call: a `CallsService` whose transcript is the scripted lines. Process-scoped,
 * so it outranks plugin-calls' own application-wide one, which needs a joined RealtimeKit call to have a transcript.
 */
export const scriptedCallsProvider = Capability.contribute(
  Capabilities.ServiceProvider,
  Service.provide(CallsService.Contract, {
    lifecycle: 'process',
    make: () => Layer.succeed(CallsService.Contract, scriptedCalls),
  }),
);

export type SimulatedCallOptions = {
  callManager: CallManager.CallManager;
  processManager: Process.Manager;
  script: Pick<Script, 'speakers'>;
  /** A scene with no tracks is not played silent: its speakers fail, each saying what is missing. */
  requireTracks?: boolean;
};

/** A seat with nothing in it: the speaker of a call that has no tracks. */
const silentSeat = { detail: SILENT, play: async () => {}, pause: () => {}, leave: async () => {} };

/**
 * A call with no network: each speaker is a fake speaker process that adds a plugin-calls simulated participant played
 * from its track, Kai's voice is one more, and each line reaches the participant process through
 * {@link scriptedCallsProvider} once it has been said. Sound and transcript share only the clock, so the same lines
 * arrive on every run. A scene with no tracks has no participants to show, since a simulated participant is its file:
 * the local user is alone in the call, and the lines still arrive.
 */
export const makeSimulatedCall = ({
  callManager,
  processManager,
  script,
  requireTracks,
}: SimulatedCallOptions): DemoCall => {
  const stage: FakeSpeakerProcess.Stage = {
    enter: async ({ name, src }) => {
      if (!src) {
        return silentSeat;
      }
      const participant = await callManager.addSimulated({ name, src });
      return { play: participant.play, pause: participant.pause, leave: participant.remove };
    },
  };
  const cast = makeCast({ processManager, script, stage, withoutTrack: requireTracks ? 'failed' : 'silent' });

  let listening: Scene['meeting'] | undefined;

  return {
    prepare: async (scene) => {
      const { meeting, media } = scene;
      listening = meeting;
      // In this tab, as the `processHost: local` setting has Start transcription do.
      await EffectEx.runAndForwardErrors(
        ParticipantControl.start(processManager, {
          roomId: Obj.getURI(meeting),
          meeting,
          meetingId: CALL_ID,
          location: 'local',
        }),
      );
      // Set even with nobody to play: a simulation is what keeps the join off the network, and the speakers add
      // themselves to it.
      await callManager.simulate(media ? [{ name: AGENT_NAME, src: `${media}/kai.webm`, agent: true }] : []);
      callManager.setRoomId(Obj.getURI(meeting));
      await cast.prepare(scene);
    },

    start: async (scene) => {
      await cast.join(scene);
      // Joining plays every track from the top, the speakers' included.
      await callManager.join();
      await cast.play(scene);
    },

    speakers: cast.speakers,
    onSpeakers: cast.subscribe,

    said: (line) => {
      if (line.speaker === 'kai') {
        return;
      }
      Effect.runSync(
        Queue.offer(segments, {
          speaker: PEOPLE[line.speaker],
          text: line.text,
          started: new Date(Date.now() - (line.end - line.start) * 1_000).toISOString(),
        }),
      );
    },

    close: async () => {
      await cast.close();
      await callManager.simulate(undefined);
      // Last, so the media is released even when the process is slow to answer.
      if (listening) {
        await stopListening(processManager, listening);
        listening = undefined;
      }
    },
  };
};
