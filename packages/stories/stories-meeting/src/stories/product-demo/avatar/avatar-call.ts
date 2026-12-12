//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';

import type * as Process from '@dxos/compute/Process';
import { Filter, Obj, Query } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import * as ParticipantControl from '@dxos/plugin-meeting/ParticipantControl';
import { Message } from '@dxos/types';

import { type DemoCall, type Scene, type SpeakerState, stopListening } from '../call.ts';
import { type RealCallOptions } from '../real-call.ts';
import * as AvatarProcess from './AvatarProcess.ts';
import { NO_SESSIONS, type Sessions, loadSessions, makeStage } from './stage.ts';

/** The avatar's key in the call, and its name until the minted sessions name one. */
const AVATAR_ID = 'avatar';
const AVATAR_NAME = 'Wayne';

/** How often the transcript is read for lines the avatar has not been told of. */
const TRANSCRIPT_POLL = 400;

/** How long the avatar may take to leave before the call closes without it. */
const LEAVE_TIMEOUT = 5_000;

export type AvatarCallOptions = RealCallOptions & {
  /** What the avatar's model is told with each line: who it is, and what it knows of the space. */
  knowledge: string;
  /** What the avatar says once it is in the call. */
  introduction: string;
};

const transcriptText = (message: Message.Message): string | undefined =>
  message.blocks.find((block) => block._tag === 'transcript')?.text;

/**
 * A real call on the configured EDGE with one other participant: a realtime avatar of an external service, played by
 * an {@link AvatarProcess} on the page's one client. The user joins with their own microphone; RealtimeKit transcribes
 * the call into the meeting's transcript through the participant process, as in any call; each new line is told to the
 * avatar's process, which has the avatar's own model answer the user's. The avatar is in the room as a guest, so its
 * answer is heard by everyone and is transcribed in turn.
 */
export const makeAvatarCall = ({
  callManager,
  processManager,
  calls,
  knowledge,
  introduction,
}: AvatarCallOptions): DemoCall => {
  let state: SpeakerState = { id: AVATAR_ID, name: AVATAR_NAME, status: 'idle' };
  const listeners = new Set<(speakers: readonly SpeakerState[]) => void>();
  let sessions: Sessions | undefined;
  let process: Process.Process<AvatarProcess.Input, AvatarProcess.Output> | undefined;
  let watching: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  /** The meeting whose participant process this call started. */
  let listening: Scene['meeting'] | undefined;
  /** What the process last said of itself, and how long its last answer took to start. */
  let said: string | undefined;
  let lastReplyMs: number | undefined;

  /** The row's detail: the last answer's latency first, since the row cuts a long line short. */
  const describe = () =>
    [
      ...(lastReplyMs === undefined ? [] : [`last reply ${(lastReplyMs / 1_000).toFixed(1)} s`]),
      ...(said ? [said] : []),
    ].join(' · ');

  const update = (change: Partial<SpeakerState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener([state]));
  };

  const gone = () => state.status === 'left' || state.status === 'failed';

  const submit = (input: AvatarProcess.Input) =>
    process && !gone()
      ? EffectEx.runAndForwardErrors(process.submitInput(input)).catch((error) =>
          log.warn('avatar process refused input', { input: input._tag, error }),
        )
      : Promise.resolve();

  /** Tells the avatar's process of each line that reaches the transcript from now on. */
  const watch = async ({ space, feed }: Scene) => {
    const read = async () => {
      const messages = await space.db.query(Query.select(Filter.type(Message.Message)).from(feed)).run();
      return messages.sort((left, right) => left.created.localeCompare(right.created));
    };
    // What was said before the avatar joined is not put to it.
    const told = new Set((await read()).map((message) => message.id));
    // Closed while the transcript was read: an interval set now would never be cleared.
    if (closed) {
      return;
    }
    let reading = false;
    watching = setInterval(async () => {
      if (reading) {
        return;
      }
      reading = true;
      try {
        for (const message of await read()) {
          const text = transcriptText(message);
          if (told.has(message.id) || text === undefined) {
            continue;
          }
          told.add(message.id);
          await submit({
            _tag: 'heard',
            line: {
              id: message.id,
              text,
              ...(message.sender.name ? { name: message.sender.name } : {}),
              ...(message.properties?.meeting?.agent === true ? { agent: true } : {}),
            },
          });
        }
      } catch (error) {
        log.warn('transcript not read for the avatar', { error });
      } finally {
        reading = false;
      }
    }, TRANSCRIPT_POLL);
  };

  return {
    live: { join: 'Join the call', status: 'You are in the call: speak, and the avatar answers.' },

    prepare: async (scene) => {
      callManager.setRoomId(Obj.getURI(scene.meeting));
      sessions = await loadSessions();
      if (!sessions) {
        update({ status: 'failed', detail: NO_SESSIONS });
        return;
      }
      update({ name: sessions.avatar.name });
      process = await EffectEx.runAndForwardErrors(
        processManager.spawn(AvatarProcess.make(makeStage({ calls, sessions, introduction })), {
          name: `Avatar: ${sessions.avatar.name}`,
          target: Obj.getURI(scene.meeting),
          // Detached: the avatar is the call's, not whatever spawned it.
          parentProcessId: undefined,
          // In the page, where the avatar's stream is.
          location: { kind: 'local' },
        }),
      );
      update({
        processId: process.pid,
        detail: `HeyGen LiveAvatar${sessions.sandbox ? ' (sandbox)' : ''}; joins when you join the call.`,
      });
      // The stream ends with the process.
      void EffectEx.runAndForwardErrors(
        process.subscribeOutputs().pipe(
          Stream.runForEach(({ status, detail, turn }) =>
            Effect.sync(() => {
              said = detail ?? said;
              lastReplyMs = turn?.latencyMs ?? lastReplyMs;
              update({ status, detail: describe() });
            }),
          ),
        ),
      ).catch((error) => log.warn('avatar status lost', { error }));
    },

    start: async (scene) => {
      const { meeting } = scene;
      const roomId = Obj.getURI(meeting);
      await callManager.join();
      // The user talks to the avatar, so their microphone is on from the join, which is the click that allows it.
      await callManager
        .turnAudioOn()
        .catch((error) => log.warn("the microphone was not turned on; use the call's own control", { error }));
      // The device's transcript exists once its session is in the meeting, so the process starts after the join.
      const meetingId = await EffectEx.runAndForwardErrors(
        calls.findMeeting({ roomId: CallsService.RoomId.make(roomId) }),
      );
      if (!meetingId) {
        throw new Error(`The room ${roomId} has no meeting after the join.`);
      }
      // Before the start, so a close while it is pending stops the listener it registers.
      listening = meeting;
      await EffectEx.runAndForwardErrors(
        ParticipantControl.start(processManager, { roomId, meeting, meetingId, location: 'local' }),
      );
      if (closed) {
        throw new Error('The call was closed while it started.');
      }
      await watch(scene);
      // Not awaited: the user is in the call and can speak while the avatar's session starts.
      void submit({
        _tag: 'join',
        speaker: { roomId, id: AVATAR_ID, name: state.name },
        knowledge,
      });
    },

    speakers: () => [state],
    onSpeakers: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // RealtimeKit transcribes what the user and the avatar say.
    said: () => {},

    close: async () => {
      closed = true;
      clearInterval(watching);
      if (process && !gone()) {
        await submit({ _tag: 'stop' });
        await new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(timer);
            listeners.delete(check);
            resolve();
          };
          const check = () => gone() && done();
          const timer = setTimeout(done, LEAVE_TIMEOUT);
          listeners.add(check);
          check();
        });
      }
      await callManager.leave();
      // Last, so the media is released even when the process is slow to answer.
      if (listening) {
        await stopListening(processManager, listening);
        listening = undefined;
      }
      log('avatar call closed');
    },
  };
};
