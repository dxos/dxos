//
// Copyright 2026 DXOS.org
//

import { Obj } from '@dxos/echo';
import { log } from '@dxos/log';

import { type DemoCall, type Scene, type SpeakerState, startListening, stopListening } from './call.ts';
import { type RealCallOptions } from './real-call.ts';
import { LOCAL_USER } from './script.ts';

export type LiveCallOptions = Omit<RealCallOptions, 'script'>;

/**
 * A real call on the configured EDGE with nobody in it but you: no script and no fake speakers. RealtimeKit transcribes
 * your microphone into the meeting's transcript through the participant process, and the space's routines work on those
 * lines as on any others. Transcription follows the call rather than the story's control, so the call view's own Join
 * starts it too, and leaving and joining again does.
 */
export const makeLiveCall = ({ callManager, processManager, calls }: LiveCallOptions): DemoCall => {
  let state: SpeakerState = { id: 'you', name: LOCAL_USER, status: 'idle', detail: 'You: joins with your microphone.' };
  const listeners = new Set<(speakers: readonly SpeakerState[]) => void>();
  const update = (change: Partial<SpeakerState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener([state]));
  };

  const subscriptions: (() => void)[] = [];
  let listening: Scene['meeting'] | undefined;
  /** Starts and stops in the order of the joins and leaves that asked for them. */
  let pending = Promise.resolve();
  const enqueue = (task: () => Promise<void>) => {
    pending = pending.then(task).catch((error) => {
      log.error('live call failed', { error });
      update({ status: 'failed', detail: error instanceof Error ? error.message : String(error) });
    });
    return pending;
  };

  const stop = async () => {
    if (listening) {
      const meeting = listening;
      listening = undefined;
      await stopListening(processManager, meeting);
    }
  };

  const begin = async (meeting: Scene['meeting']) => {
    // A join that replaced an earlier one may be in another RealtimeKit meeting.
    await stop();
    if (!callManager.joined) {
      return;
    }
    await callManager
      .turnAudioOn()
      .catch((error) => log.warn("the microphone was not turned on; use the call's own control", { error }));
    listening = meeting;
    await startListening(processManager, calls, meeting);
    update({ status: 'live', detail: 'You are in the call, and it is being transcribed.' });
  };

  return {
    live: { join: 'Join the call', status: 'Speak: the transcript and the outline follow you.' },

    prepare: async ({ meeting }) => {
      callManager.setRoomId(Obj.getURI(meeting));
      subscriptions.push(
        callManager.roomJoined.on(() => void enqueue(() => begin(meeting))),
        callManager.left.on(
          () =>
            void enqueue(async () => {
              await stop();
              update({ status: 'left', detail: 'You left; join again from the call.' });
            }),
        ),
      );
    },

    start: async () => {
      update({ status: 'joining' });
      try {
        await callManager.join();
      } catch (error) {
        // After the leave a failed join reports, which would show in its place.
        await enqueue(() => Promise.reject(error));
        throw error;
      }
    },

    speakers: () => [state],
    onSpeakers: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // RealtimeKit transcribes what you say.
    said: () => {},

    close: async () => {
      subscriptions.splice(0).forEach((unsubscribe) => unsubscribe());
      await callManager.leave();
      await enqueue(stop);
      log('live call closed');
    },
  };
};
