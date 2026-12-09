//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import type * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import type * as Stream from 'effect/Stream';

import { BaseError } from '@dxos/errors';

/** calls-service or RealtimeKit refused or failed. */
export class CallsError extends BaseError.extend('CallsError', 'The calls service failed.') {}

/** The caller is not a member of the space of the room's object. */
export class NotAllowedError extends BaseError.extend('CallsNotAllowedError', 'Not allowed to join the room.') {}

/** The local implementation was asked about a meeting this device is not in. */
export class NotJoinedError extends BaseError.extend('CallsNotJoinedError', 'This device is not in the meeting.') {}

/** The EDGE implementation was asked to join a room. */
export class NotSupportedError extends BaseError.extend(
  'CallsNotSupportedError',
  'Not supported in this environment.',
) {}

export type Failure = CallsError | NotAllowedError | NotJoinedError | NotSupportedError;

/** What a device needs to join a room's RealtimeKit meeting. */
export const RoomTicket = Schema.Struct({
  /** The ECHO URI (`echo://<spaceId>/<objectId>`) of the object the call is for: a Meeting or a Channel. */
  roomId: Schema.String,
  /** The RealtimeKit meeting the room maps to. */
  meetingId: Schema.String,
  /** A RealtimeKit participant token, minted by calls-service. */
  authToken: Schema.String,
});
export type RoomTicket = Schema.Schema.Type<typeof RoomTicket>;

/** One participant of a meeting, as RealtimeKit reports it. */
export const Participant = Schema.Struct({
  /** The participant's RealtimeKit `name`, which calls-service sets to the verified identity DID. */
  identity: Schema.String,
  /** `customParticipantId`; client-supplied, so never used to attribute speech. */
  device: Schema.String,
  host: Schema.Boolean,
  /** A hidden participant, such as the agent; never shown in the roster. */
  hidden: Schema.Boolean,
  audio: Schema.Boolean,
  video: Schema.Boolean,
  screenshare: Schema.Boolean,
});
export type Participant = Schema.Schema.Type<typeof Participant>;

/** One final transcribed span of one speaker's speech. */
export const SpeakerSegment = Schema.Struct({
  /** The speaker's identity DID, from the participant's `name`. */
  speaker: Schema.String,
  text: Schema.String,
  /** ISO-8601, when RealtimeKit received it; with `speaker`, the dedupe key. */
  started: Schema.String,
  /** The agent WebSocket reports it; the SDK does not. */
  ended: Schema.optional(Schema.String),
});
export type SpeakerSegment = Schema.Schema.Type<typeof SpeakerSegment>;

export interface Service {
  /** The room's meeting and a token to join it, creating the meeting if the room has none; local only. */
  joinRoom(roomId: string, deviceKey: string): Effect.Effect<RoomTicket, Failure>;
  /** The room's meeting id, never creating a meeting or adding a participant. */
  findMeeting(roomId: string): Effect.Effect<string | undefined, Failure>;
  /** The meeting's current roster, hidden participants marked. */
  participants(meetingId: string): Effect.Effect<readonly Participant[], Failure>;
  /** Every speaker's final segments, once each, in arrival order, until the meeting's session ends. */
  transcript(meetingId: string): Stream.Stream<SpeakerSegment, Failure>;
}

/**
 * Meeting administration and listening to a meeting's transcription. One implementation per environment: the SDK
 * session locally, the RealtimeKit agent WebSocket on EDGE.
 */
export class CallsService extends Context.Service<CallsService, Service>()('@dxos/plugin-calls/CallsService') {}
