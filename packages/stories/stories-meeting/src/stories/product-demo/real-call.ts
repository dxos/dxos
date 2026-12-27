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

import { type DemoCall, type Scene, startListening, stopListening } from './call.ts';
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
 * lines say and when they arrive is whatever the service heard. The speakers come on Play; joining from the call
 * view puts the user in the call alone, transcribed the same. Kai has no voice here: an agent participant is one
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

  const subscriptions: (() => void)[] = [];
  /** Whether the room is entered, which `CallManager.joined` reports before the media connects. */
  let inRoom = false;
  let listening: Scene['meeting'] | undefined;
  /** The last start or stop of transcription, which run in the order of the joins and leaves that asked for them. */
  let transcription = Promise.resolve();
  const enqueue = (task: () => Promise<void>) => {
    transcription = transcription.catch(() => {}).then(task);
    transcription.catch((error) => log.error('transcription of the call failed', { error }));
  };

  const stop = async () => {
    if (listening) {
      const meeting = listening;
      listening = undefined;
      await stopListening(processManager, meeting);
    }
  };

  const listen = async (meeting: Scene['meeting']) => {
    // A join that follows another may be in another RealtimeKit meeting.
    await stop();
    if (inRoom) {
      listening = meeting;
      await startListening(processManager, calls, meeting);
    }
  };

  /** Puts the device in the call, or waits for a join made in the call view that is still connecting. */
  const enter = async () => {
    if (!callManager.joined) {
      await callManager.join();
    } else if (!inRoom) {
      await new Promise<void>((resolve, reject) => {
        const waits = [
          callManager.roomJoined.on(() => settle(resolve)),
          callManager.left.on(() => settle(() => reject(new Error('The call was left while it was joined.')))),
        ];
        const settle = (done: () => void) => {
          waits.forEach((unsubscribe) => unsubscribe());
          done();
        };
      });
    }
    await transcription;
  };

  return {
    prepare: async (scene) => {
      const { meeting } = scene;
      callManager.setRoomId(Obj.getURI(meeting));
      // Follows the call rather than Play, so joining from the call view alone is transcribed too.
      subscriptions.push(
        callManager.roomJoined.on(() => {
          inRoom = true;
          enqueue(() => listen(meeting));
        }),
        callManager.left.on(() => {
          inRoom = false;
          enqueue(stop);
        }),
      );
      await cast.prepare(scene);
    },

    start: async (scene) => {
      await enter();
      log('device joined the call', { roomId: Obj.getURI(scene.meeting) });
      // On one cue, once every speaker is in the room, so the conversation keeps its timing.
      await cast.join(scene);
      await cast.play(scene);
    },

    speakers: cast.speakers,
    onSpeakers: cast.subscribe,

    // RealtimeKit transcribes what everyone publishes.
    said: () => {},

    close: async () => {
      subscriptions.splice(0).forEach((unsubscribe) => unsubscribe());
      await cast.close();
      await callManager.leave();
      log('call closed');
      // Last, so the media is released even when the process is slow to answer.
      enqueue(stop);
      await transcription;
    },
  };
};
