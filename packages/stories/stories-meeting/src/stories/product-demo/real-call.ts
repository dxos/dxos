//
// Copyright 2026 DXOS.org
//

import type * as Process from '@dxos/compute/Process';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as CallGuest from '@dxos/plugin-calls/CallGuest';
import type * as CallManager from '@dxos/plugin-calls/CallManager';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import * as ParticipantControl from '@dxos/plugin-meeting/ParticipantControl';

import { type DemoCall, type Scene, stopListening } from './call.ts';
import { NO_TRACK, makeCast } from './cast.ts';
import type * as FakeSpeakerProcess from './FakeSpeakerProcess.ts';
import { type Script } from './script.ts';

export type RealCallOptions = {
  callManager: CallManager.CallManager;
  processManager: Process.Manager;
  /** The device's own `CallsService`: it joins each speaker and resolves the room's RealtimeKit meeting. */
  calls: CallsService.Client;
  /** Says who speaks on the call. */
  script: Pick<Script, 'speakers'>;
};

/** What a speaker says about itself when calls-service named it by the user's DID alone. */
export const UNLABELLED =
  'calls-service ignored the guest name, so the transcript attributes this voice to you until EDGE names guests.';

/**
 * A real call on the configured EDGE, through the page's one client: each speaker of the script is a fake speaker
 * process that joins the room's RealtimeKit meeting as a guest of the user's identity, under a participant id and
 * name of its own, and publishes its track as its microphone and camera. The transcript is RealtimeKit's
 * transcription of that sound, read by the participant process through plugin-calls' own `CallsService`, so what the
 * lines say and when they arrive is whatever the service heard. Kai has no voice here: an agent participant is one
 * only calls-service may add.
 */
export const makeRealCall = ({ callManager, processManager, calls, script }: RealCallOptions): DemoCall => {
  const stage: FakeSpeakerProcess.Stage = {
    enter: async ({ roomId, id, name, src }) => {
      if (!src) {
        // A guest's microphone and camera are its track.
        throw new Error(NO_TRACK);
      }
      const participantId = CallGuest.guestParticipantId(roomId, id);
      const { authToken } = await EffectEx.runAndForwardErrors(
        calls.joinRoom({ roomId: CallsService.RoomId.make(roomId), deviceKey: participantId, guestName: name }),
      );
      const guest = await CallGuest.CallGuest.join({ authToken, participantId, name, src });
      log('speaker joined the call', { id, participantId, labelled: guest.labelled });
      return {
        detail: guest.labelled ? undefined : UNLABELLED,
        play: () => guest.start(),
        pause: () => guest.pause(),
        leave: () => guest.leave(),
      };
    },
  };
  const cast = makeCast({ processManager, script, stage, withoutTrack: 'failed' });

  let listening: Scene['meeting'] | undefined;

  return {
    prepare: async (scene) => {
      callManager.setRoomId(Obj.getURI(scene.meeting));
      await cast.prepare(scene);
    },

    start: async (scene) => {
      const { meeting } = scene;
      const roomId = Obj.getURI(meeting);
      await callManager.join();
      log('device joined the call', { roomId });
      // The device's transcript exists once its session is in the meeting, so the process starts after the join.
      const meetingId = await EffectEx.runAndForwardErrors(
        calls.findMeeting({ roomId: CallsService.RoomId.make(roomId) }),
      );
      if (!meetingId) {
        throw new Error(`The room ${roomId} has no meeting after the join.`);
      }
      log('room meeting found', { meetingId });
      listening = meeting;
      await EffectEx.runAndForwardErrors(
        ParticipantControl.start(processManager, { roomId, meeting, meetingId, location: 'local' }),
      );
      // On one cue, once every speaker is in the room, so the conversation keeps its timing.
      await cast.join(scene);
      await cast.play(scene);
    },

    speakers: cast.speakers,
    onSpeakers: cast.subscribe,

    // RealtimeKit transcribes what the speakers publish.
    said: () => {},

    close: async () => {
      await cast.close();
      await callManager.leave();
      log('call closed');
      // Last, so the media is released even when the process is slow to answer.
      if (listening) {
        await stopListening(processManager, listening);
        listening = undefined;
      }
    },
  };
};
