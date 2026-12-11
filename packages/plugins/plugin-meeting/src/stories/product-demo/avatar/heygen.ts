//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { Room, RoomEvent } from 'livekit-client';

import { log } from '@dxos/log';

/**
 * A HeyGen LiveAvatar session in FULL mode (docs.liveavatar.com): HeyGen runs the model, the voice and the avatar's
 * video, and publishes the avatar into a LiveKit room. The page is given a session token, never the API key: the
 * token starts and stops its one session, through the routes HeyGen's API serves for a platform key.
 */
const HEYGEN = 'https://api.heygen.com/v3/live-avatar';

/** The room topics LiveAvatar's commands are sent on and its events arrive on. */
const CONTROL_TOPIC = 'agent-control';
const RESPONSE_TOPIC = 'agent-response';

/** How long the avatar's picture and sound may take to appear in the room. */
const TRACKS_TIMEOUT = 20_000;

const Started = Schema.Struct({
  data: Schema.Struct({
    livekit_url: Schema.String,
    livekit_client_token: Schema.String,
    max_session_duration: Schema.optional(Schema.NullOr(Schema.Number)),
  }),
});

const Refused = Schema.Struct({
  message: Schema.optional(Schema.String),
  error: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
});

/** An event of the room's response topic; `text` is what was said, on the transcription events. */
const ResponseEvent = Schema.Struct({
  event_type: Schema.String,
  text: Schema.optional(Schema.String),
  end_reason: Schema.optional(Schema.String),
});

const decodeResponseEvent = Schema.decodeUnknownOption(Schema.fromJsonString(ResponseEvent));

/**
 * What a session reports: the avatar started or stopped speaking; the words its model gave it to say, as they are
 * generated (`whole: false`) and once per utterance in full; and the session's end.
 */
export type SessionEvent =
  | { _tag: 'speaking' }
  | { _tag: 'silent' }
  | { _tag: 'said'; text: string; whole: boolean }
  | { _tag: 'ended'; reason: string };

export type AvatarSession = {
  /** The avatar's voice and picture. */
  audio: MediaStreamTrack;
  video: MediaStreamTrack;
  /** Seconds the service lets the session run; a sandbox session's is a minute. */
  maxDuration?: number;
  /** Has the service's model answer `prompt` and the avatar speak the answer. */
  ask(prompt: string): Promise<void>;
  /** Has the avatar speak `text` as it is. */
  say(text: string): Promise<void>;
  /** Stops what the avatar is saying, and what it had queued. */
  interrupt(): Promise<void>;
  /** Leaves the room and stops the session, so it is metered no longer. */
  close(): Promise<void>;
};

/** The service's reason for refusing a request, without the response's other fields. */
const refusal = async (response: Response): Promise<string> => {
  const body = Schema.decodeUnknownOption(Refused)(await response.json().catch(() => undefined));
  const message = body._tag === 'Some' ? (body.value.error?.message ?? body.value.message) : undefined;
  return `${response.status}${message ? ` ${message}` : ''}`;
};

/** How long the service may take to acknowledge a stop. */
const STOP_TIMEOUT = 5_000;

/** Stops the token's session; `keepalive` lets the request outlive a page that is closing. */
export const stopSession = (token: string): Promise<void> =>
  fetch(`${HEYGEN}/sessions/stop`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'authorization': `Bearer ${token}` },
    body: JSON.stringify({ reason: 'USER_CLOSED' }),
    keepalive: true,
    // Bounded, so a request that stalls does not hold up leaving the call.
    signal: AbortSignal.timeout(STOP_TIMEOUT),
  }).then(
    () => undefined,
    (error) => log.warn('avatar session not stopped', { error }),
  );

/**
 * Starts the token's session and joins its room; resolves once the avatar's voice and picture are there. A token
 * starts one session, so one whose session has run is refused.
 */
export const openSession = async (token: string, onEvent: (event: SessionEvent) => void): Promise<AvatarSession> => {
  const response = await fetch(`${HEYGEN}/sessions/start`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`HeyGen did not start the session: ${await refusal(response)}`);
  }
  const { data } = Schema.decodeUnknownSync(Started)(await response.json());

  const room = new Room();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let closed = false;
  let audio: MediaStreamTrack | undefined;
  let video: MediaStreamTrack | undefined;
  let avatar: string | undefined;
  const voices = new Map<string, MediaStreamTrack>();
  let found: (() => void) | undefined;

  const end = (reason: string) => {
    if (!closed) {
      closed = true;
      onEvent({ _tag: 'ended', reason });
    }
  };

  room.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
    const owner = participant.identity;
    if (track.kind === 'video') {
      video = track.mediaStreamTrack;
      avatar = owner;
    } else if (track.kind === 'audio') {
      voices.set(owner, track.mediaStreamTrack);
    }
    // The avatar is the participant with a picture; the service's agent publishes a silent track of its own.
    audio = avatar === undefined ? undefined : voices.get(avatar);
    if (audio && video) {
      found?.();
    }
  });
  room.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
    if (topic !== RESPONSE_TOPIC) {
      return;
    }
    const decoded = decodeResponseEvent(decoder.decode(payload));
    if (decoded._tag === 'None') {
      return;
    }
    const { event_type: type, text, end_reason: reason } = decoded.value;
    switch (type) {
      case 'avatar.speak_started':
        return onEvent({ _tag: 'speaking' });
      case 'avatar.speak_ended':
        return onEvent({ _tag: 'silent' });
      case 'avatar.transcription.chunk':
        return text ? onEvent({ _tag: 'said', text: text.trim(), whole: false }) : undefined;
      case 'avatar.transcription':
        return text ? onEvent({ _tag: 'said', text: text.trim(), whole: true }) : undefined;
      case 'session.stopped':
        return end(reason ?? 'stopped');
    }
  });
  room.on(RoomEvent.Disconnected, () => end('disconnected'));

  const send = (event: Record<string, string>) =>
    room.localParticipant
      .publishData(encoder.encode(JSON.stringify(event)), { reliable: true, topic: CONTROL_TOPIC })
      .then(() => undefined);

  const close = async () => {
    closed = true;
    await room.disconnect().catch((error) => log.warn('avatar room not left', { error }));
    await stopSession(token);
  };

  let expire: ReturnType<typeof setTimeout> | undefined;
  // One deadline for the connect and the tracks, since the connect alone may outlast it.
  const deadline = new Promise<never>((_resolve, reject) => {
    expire = setTimeout(
      () =>
        reject(new Error(`The avatar did not appear in its room at ${data.livekit_url} within ${TRACKS_TIMEOUT} ms.`)),
      TRACKS_TIMEOUT,
    );
  });
  // Handled from the start, so a deadline that passes after the start failed is not reported as unhandled.
  deadline.catch(() => {});
  const tracks = new Promise<void>((resolve) => {
    found = resolve;
  });
  try {
    await Promise.race([room.connect(data.livekit_url, data.livekit_client_token).then(() => tracks), deadline]);
    // Stopped by the service between connecting and publishing: nothing would renew a session returned now.
    if (closed) {
      throw new Error('The avatar session stopped while it started.');
    }
  } catch (error) {
    await close();
    throw error;
  } finally {
    clearTimeout(expire);
  }
  if (!audio || !video) {
    await close();
    throw new Error('The avatar published no voice or picture.');
  }

  return {
    audio,
    video,
    maxDuration: data.max_session_duration ?? undefined,
    ask: (prompt) => send({ event_type: 'avatar.speak_response', text: prompt }),
    say: (text) => send({ event_type: 'avatar.speak_text', text }),
    interrupt: () => send({ event_type: 'avatar.interrupt' }),
    close,
  };
};
