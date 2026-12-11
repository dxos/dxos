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

import * as ParticipantControl from '../../process/ParticipantControl.ts';
import { type DemoCall } from './call.ts';
import { AGENT_NAME, SPEAKERS } from './script.ts';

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
};

/**
 * A call with no network: the speakers and Kai are plugin-calls' simulated participants, each played from a track, and
 * each line reaches the participant process through {@link scriptedCallsProvider} once it has been said. Sound and
 * transcript share only the clock, so the same lines arrive on every run. A scene with no tracks has no participants
 * to show, since a simulated participant is its file: the local user is alone in the call, and the lines still arrive.
 */
export const makeSimulatedCall = ({ callManager, processManager }: SimulatedCallOptions): DemoCall => ({
  prepare: async ({ meeting, media }) => {
    // In this tab, as the `processHost: local` setting has Start transcription do.
    await EffectEx.runAndForwardErrors(
      ParticipantControl.start(processManager, {
        roomId: Obj.getURI(meeting),
        meeting,
        meetingId: CALL_ID,
        location: 'local',
      }),
    );
    // Set even with nobody to play: a simulation is what keeps the join off the network.
    await callManager.simulate(
      media
        ? [
            ...Object.entries(SPEAKERS).map(([id, name]) => ({ name, src: `${media}/${id}.webm` })),
            { name: AGENT_NAME, src: `${media}/kai.webm`, agent: true },
          ]
        : [],
    );
    callManager.setRoomId(Obj.getURI(meeting));
  },

  // Joining plays every track from the top.
  start: () => callManager.join(),

  said: (line) => {
    if (line.speaker === 'kai') {
      return;
    }
    Effect.runSync(
      Queue.offer(segments, {
        speaker: SPEAKERS[line.speaker],
        text: line.text,
        started: new Date(Date.now() - (line.end - line.start) * 1_000).toISOString(),
      }),
    );
  },

  close: async () => {
    await callManager.simulate(undefined);
  },
});
