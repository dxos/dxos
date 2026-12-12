//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as CallGuest from '@dxos/plugin-calls/CallGuest';
import * as CallsService from '@dxos/plugin-calls/CallsService';

import { UNLABELLED } from '../real-call.ts';
import type * as AvatarProcess from './AvatarProcess.ts';
import { type AvatarSession, type SessionEvent, openSession, stopSession } from './heygen.ts';

/** Where storybook serves what `autocue/avatar-session.mjs` wrote. */
export const SESSIONS_URL = '/product-demo/avatar/session.json';

const MINT = 'node packages/stories/stories-meeting/autocue/avatar-session.mjs';

/** What the avatar says about itself when the story was given no session to start. */
export const NO_SESSIONS = `No HeyGen session: run \`${MINT}\` with HEYGEN_API_KEY set, then reload.`;

/** What it says once every token's session has run. */
export const SESSIONS_USED = `Every HeyGen session has run: run \`${MINT}\` again, then reload.`;

/** The session tokens `autocue/avatar-session.mjs` minted, and the avatar they are for. */
export const Sessions = Schema.Struct({
  /** A sandbox session is free, allows one avatar, and ends after a minute. */
  sandbox: Schema.Boolean,
  avatar: Schema.Struct({ id: Schema.String, name: Schema.String }),
  sessions: Schema.Array(Schema.Struct({ id: Schema.String, token: Schema.String })),
});
export type Sessions = Schema.Schema.Type<typeof Sessions>;

/** The minted sessions, or nothing when the script has not been run. Storybook answers a missing file with a page. */
export const loadSessions = async (): Promise<Sessions | undefined> => {
  const response = await fetch(SESSIONS_URL, { cache: 'no-store' });
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) {
    return undefined;
  }
  const decoded = Schema.decodeUnknownOption(Sessions)(await response.json());
  return decoded._tag === 'Some' && decoded.value.sessions.length > 0 ? decoded.value : undefined;
};

/** The picture the avatar publishes into the call, whatever its service streams. */
const FRAME = { width: 640, height: 360, rate: 25 };

/**
 * How long a session's own greeting is kept out of the call if the avatar does not fall silent sooner, and how long
 * after it falls silent: the end of what it was saying is still on its way when the service reports the silence.
 */
const GREETING_MS = 6_000;
const GREETING_TAIL_MS = 1_000;

/** How long after the avatar's guest is in the call it introduces itself: the call takes a moment to carry its voice. */
const INTRODUCTION_DELAY_MS = 2_000;

/**
 * The avatar's voice and picture as one pair of tracks that outlives any one session of the service: the call's guest
 * publishes these, and each session's stream is routed into them, so a session can end and the next begin without the
 * guest leaving the call.
 */
const makeOutput = () => {
  const audioContext = new AudioContext();
  const destination = audioContext.createMediaStreamDestination();
  const canvas = document.createElement('canvas');
  canvas.width = FRAME.width;
  canvas.height = FRAME.height;
  const context = canvas.getContext('2d');
  const player = document.createElement('video');
  player.muted = true;
  player.playsInline = true;
  // A timer, not animation frames: a tab in the background stops those, and the call would freeze on a frame.
  const timer = setInterval(() => {
    if (context && player.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && player.videoWidth > 0) {
      const scale = Math.max(FRAME.width / player.videoWidth, FRAME.height / player.videoHeight);
      const width = player.videoWidth * scale;
      const height = player.videoHeight * scale;
      context.drawImage(player, (FRAME.width - width) / 2, (FRAME.height - height) / 2, width, height);
    }
  }, 1_000 / FRAME.rate);
  context?.fillRect(0, 0, FRAME.width, FRAME.height);
  const [video] = canvas.captureStream(FRAME.rate).getVideoTracks();
  const [audio] = destination.stream.getAudioTracks();
  let source: { node: MediaStreamAudioSourceNode; gain: GainNode; sink: HTMLAudioElement } | undefined;

  const disconnect = () => {
    source?.node.disconnect();
    source?.gain.disconnect();
    if (source) {
      source.sink.srcObject = null;
    }
    source = undefined;
  };

  return {
    audio,
    video,
    /** Routes a session's stream into the tracks; `audible` false keeps its voice out until {@link unmute}. */
    connect: async (session: AvatarSession, audible: boolean) => {
      disconnect();
      await audioContext.resume();
      const stream = new MediaStream([session.audio]);
      // Chromium feeds a remote track to Web Audio only while a media element plays it; muted, so it is heard once,
      // through the call.
      const sink = new Audio();
      sink.muted = true;
      sink.srcObject = stream;
      void sink.play().catch((error) => log.warn('avatar voice sink did not play', { error }));
      const node = audioContext.createMediaStreamSource(stream);
      const gain = audioContext.createGain();
      gain.gain.value = audible ? 1 : 0;
      node.connect(gain).connect(destination);
      source = { node, gain, sink };
      player.srcObject = new MediaStream([session.video]);
      await player.play().catch((error) => log.warn('avatar picture did not play', { error }));
    },
    unmute: () => {
      if (source) {
        source.gain.gain.value = 1;
      }
    },
    close: async () => {
      clearInterval(timer);
      disconnect();
      player.srcObject = null;
      audio.stop();
      video.stop();
      await audioContext.close();
    },
  };
};

export type StageOptions = {
  /** The device's own `CallsService`, which admits the avatar as a guest of the user's identity. */
  calls: CallsService.Client;
  /** The minted sessions; each token's session is started when it is needed. */
  sessions: Sessions;
  /** What the avatar says once it is in the call, in place of its service's own greeting. */
  introduction: string;
};

/**
 * Where the avatar's process enters: a HeyGen LiveAvatar session for its voice, picture and model, and the room's
 * RealtimeKit meeting, which it joins as a guest of the user's identity publishing that voice and picture as its
 * microphone and camera. A sandbox session ends after a minute, so when a session ends the next token's is started
 * behind the same guest.
 */
export const makeStage = ({ calls, sessions, introduction }: StageOptions): AvatarProcess.Stage => ({
  enter: async ({ roomId, id, name }) => {
    const tokens = sessions.sessions.map(({ token }) => token);
    const events: AvatarProcess.SeatEvent[] = [];
    const output = makeOutput();
    let left = false;
    let count = 0;
    let current: { token: string; session: AvatarSession } | undefined;
    /** Settles once the session in use is ready, so a question asked while one is starting waits for it. */
    let ready: Promise<AvatarSession | undefined> = Promise.resolve(undefined);
    /**
     * While a session says its service's greeting, which is neither heard nor reported: the first is said before the
     * avatar is in the call, and a later one would interrupt the conversation.
     */
    let greeting = false;

    const describe = () =>
      [
        `HeyGen ${sessions.sandbox ? 'sandbox ' : ''}session ${count} of ${sessions.sessions.length}`,
        ...(current?.session.maxDuration ? [`ends after ${current.session.maxDuration} s`] : []),
      ].join(', ');

    let labelled = false;
    const detail = () => (labelled ? describe() : `${describe()}. ${UNLABELLED}`);

    /** The timers still to fire, so leaving the call clears them. */
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (run: () => void, delay: number) => {
      // A session that finishes starting after the avatar left would otherwise set a timer nothing clears.
      if (left) {
        return;
      }
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!left) {
          run();
        }
      }, delay);
      timers.add(timer);
    };

    const endGreeting = () => {
      if (greeting) {
        greeting = false;
        output.unmute();
      }
    };

    /** Starts the next token's session that will start, and routes it into the call. */
    const open = async (): Promise<AvatarSession | undefined> => {
      while (!left && tokens.length > 0) {
        const [token] = tokens.splice(0, 1);
        count++;
        const number = count;
        const onEvent = (event: SessionEvent) => {
          if (number !== count || left) {
            return;
          }
          if (event._tag === 'ended') {
            // Only a session that was in use: one that ends while it is starting is skipped by the loop below.
            if (current?.token === token) {
              log('avatar session ended', { number, reason: event.reason });
              // Not awaited: the ended session's room is still held, and leaving it must not delay the next session.
              void current.session.close().catch((error) => log.warn('ended avatar session not closed', { error }));
              current = undefined;
              ready = renew(event.reason);
            }
            return;
          }
          if (greeting) {
            if (event._tag === 'silent') {
              later(() => number === count && endGreeting(), GREETING_TAIL_MS);
            }
            return;
          }
          events.push(event);
        };
        try {
          const session = await openSession(token, onEvent);
          if (left) {
            await session.close();
            return undefined;
          }
          current = { token, session };
          greeting = true;
          await output.connect(session, false);
          await session.interrupt().catch((error) => log.warn('avatar greeting not interrupted', { error }));
          later(() => number === count && endGreeting(), GREETING_MS);
          return session;
        } catch (error) {
          // A token whose session has run, or a session that did not come up: the next token may still start.
          log.warn('avatar session not opened', { number, error });
        }
      }
      return undefined;
    };

    /** After a session ended: the next one, or the avatar's end when no token is left. */
    const renew = async (reason: string): Promise<AvatarSession | undefined> => {
      events.push({ _tag: 'silent' });
      const session = await open();
      if (left) {
        return undefined;
      }
      if (!session) {
        events.push({ _tag: 'ended', reason: `The last session ended (${reason}). ${SESSIONS_USED}` });
        return undefined;
      }
      events.push({ _tag: 'note', detail: detail() });
      return session;
    };

    /** Stops the session in use even when the page goes away with the avatar still in the call. */
    const onPageHide = () => {
      if (current) {
        void stopSession(current.token);
      }
    };
    window.addEventListener('pagehide', onPageHide);

    const release = async () => {
      left = true;
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      window.removeEventListener('pagehide', onPageHide);
      const closing = current;
      current = undefined;
      await closing?.session.close();
      await output.close();
    };

    let guest: CallGuest.CallGuest;
    try {
      ready = open();
      if (!(await ready)) {
        throw new Error(`No HeyGen session started. ${SESSIONS_USED}`);
      }
      const participantId = CallGuest.guestParticipantId(roomId, id);
      const { authToken } = await EffectEx.runAndForwardErrors(
        calls.joinRoom({ roomId: CallsService.RoomId.make(roomId), deviceKey: participantId, guestName: name }),
      );
      guest = await CallGuest.CallGuest.publish({
        authToken,
        participantId,
        name,
        audioTrack: output.audio,
        videoTrack: output.video,
      });
    } catch (error) {
      await release();
      throw error;
    }
    labelled = guest.labelled;
    log('avatar joined the call', { id, labelled });
    later(async () => {
      const session = await ready;
      if (session && !left) {
        endGreeting();
        await session.say(introduction).catch((error) => log.warn('avatar did not introduce itself', { error }));
      }
    }, INTRODUCTION_DELAY_MS);

    return {
      detail: detail(),
      ask: async (prompt) => {
        const session = await ready;
        if (!session) {
          throw new Error('The avatar has no session to answer with.');
        }
        endGreeting();
        await session.ask(prompt);
      },
      drain: () => events.splice(0, events.length),
      leave: async () => {
        await release();
        await guest.leave();
      },
    };
  },
});
