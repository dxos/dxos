//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Service from '@dxos/compute/Service';
import { BaseError } from '@dxos/errors';
import { IdentityDid } from '@dxos/keys';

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

/** calls-service reserves this `custom_participant_id` prefix for agents and refuses it from clients. */
export const AGENT_ID_PREFIX = 'dxos-agent-';

/** True for a meeting's agent participant, by its device id (`customParticipantId`). */
export const isAgentParticipant = (device: string | undefined): boolean => device?.startsWith(AGENT_ID_PREFIX) ?? false;

/** A participant's RealtimeKit `name`, split into who calls-service verified and the voice that identity presents. */
export type ParticipantName = {
  /** The verified identity DID; the whole name when calls-service did not name the participant. */
  identity: string;
  /** What the identity calls a voice it added beside itself (`guestName`); absent for the identity's own device. */
  label?: string;
};

/**
 * Splits a participant's RealtimeKit `name`: calls-service sets it to the caller's identity DID, or to
 * `<identityDid>/<label>` for a guest that identity added. Any other name is kept whole.
 */
export const parseParticipantName = (name: string): ParticipantName => {
  const separator = name.indexOf('/');
  const identity = separator < 0 ? name : name.slice(0, separator);
  const label = separator < 0 ? '' : name.slice(separator + 1);
  return label.length > 0 && IdentityDid.isValid(identity) ? { identity, label } : { identity: name };
};

/** What a failed call carries as its `cause`. */
export type Failure = CallsError | NotAllowedError | NotJoinedError | NotSupportedError;

/** The ECHO URI (`echo://<spaceId>/<objectId>`) of the object a call is for: a Meeting or a Channel. */
export const RoomId = Schema.String.pipe(Schema.brand('@dxos/plugin-calls/RoomId'));
export type RoomId = Schema.Schema.Type<typeof RoomId>;

/**
 * A RealtimeKit meeting id. calls-service resolves a room to the oldest active meeting titled with its {@link RoomId},
 * so the same room can map to different meetings over time.
 */
export const MeetingId = Schema.String.pipe(Schema.brand('@dxos/plugin-calls/MeetingId'));
export type MeetingId = Schema.Schema.Type<typeof MeetingId>;

/** Brands a meeting id read from RealtimeKit or calls-service, which may report none. */
export const toMeetingId = (meetingId: string | undefined): MeetingId | undefined =>
  meetingId === undefined ? undefined : MeetingId.make(meetingId);

/** What a device needs to join a room's RealtimeKit meeting. */
export const RoomTicket = Schema.Struct({
  roomId: RoomId,
  /** The RealtimeKit meeting the room maps to. */
  meetingId: MeetingId,
  /** A RealtimeKit participant token, minted by calls-service. */
  authToken: Schema.String,
});
export type RoomTicket = Schema.Schema.Type<typeof RoomTicket>;

/** One participant of a meeting, as RealtimeKit reports it. */
export const Participant = Schema.Struct({
  /**
   * The participant's RealtimeKit `name`, which calls-service sets to the verified identity DID, or to
   * `<identityDid>/<label>` for a guest; read it through {@link parseParticipantName}.
   */
  identity: Schema.String,
  /** `customParticipantId`; client-supplied, so never used to attribute speech. */
  device: Schema.String,
  /** A hidden participant, such as the agent; never shown in the roster. */
  hidden: Schema.Boolean,
  audio: Schema.Boolean,
  video: Schema.Boolean,
  screenshare: Schema.Boolean,
});
export type Participant = Schema.Schema.Type<typeof Participant>;

/** One final transcribed span of one speaker's speech. */
export const SpeakerSegment = Schema.Struct({
  /** The participant's `name`: the speaker's identity DID, or `<identityDid>/<label>` for a guest. */
  speaker: Schema.String,
  text: Schema.String,
  /** ISO-8601, when RealtimeKit received it; with `speaker`, the dedupe key. */
  started: Schema.String,
  /** The agent WebSocket reports it; the SDK does not. */
  ended: Schema.optional(Schema.String),
});
export type SpeakerSegment = Schema.Schema.Type<typeof SpeakerSegment>;

/** A span whose speech may be missing: the agent reconnected after RealtimeKit's resume grace period. */
export const TranscriptGap = Schema.TaggedStruct('TranscriptGap', {
  /** ISO-8601: when the agent WebSocket dropped. */
  from: Schema.String,
  /** ISO-8601: when the fresh connection subscribed. */
  to: Schema.String,
});
export type TranscriptGap = Schema.Schema.Type<typeof TranscriptGap>;

/** What the transcript stream carries, in arrival order. */
export const TranscriptEvent = Schema.Union([SpeakerSegment, TranscriptGap]);
export type TranscriptEvent = Schema.Schema.Type<typeof TranscriptEvent>;

export const isTranscriptGap = Schema.is(TranscriptGap);

/** Names a room by the ECHO URI of the object the call is for. */
export const RoomRequest = Schema.Struct({ roomId: RoomId });
export type RoomRequest = Schema.Schema.Type<typeof RoomRequest>;

export const JoinRoomRequest = Schema.Struct({
  roomId: RoomId,
  /** The joining device's key, or for a guest an id of the caller's choosing. */
  deviceKey: Schema.String,
  /** Joins a voice the caller presents beside itself, named `<identityDid>/<guestName>`. */
  guestName: Schema.optional(Schema.String),
});
export type JoinRoomRequest = Schema.Schema.Type<typeof JoinRoomRequest>;

/** Names a meeting by its RealtimeKit meeting id. */
export const MeetingRequest = Schema.Struct({ meetingId: MeetingId });
export type MeetingRequest = Schema.Schema.Type<typeof MeetingRequest>;

/**
 * Meeting administration and listening to a meeting's transcription. One implementation per environment: the SDK
 * session locally, the RealtimeKit agent WebSocket on EDGE. A failure is a `Service.CallError` whose cause is one of
 * this module's errors.
 */
export const Contract = Service.make('org.dxos.service.calls', {
  version: '0.1.0',
  methods: {
    /** The room's meeting and a token to join it, creating the meeting if the room has none; local only. */
    joinRoom: { payload: JoinRoomRequest, success: RoomTicket },
    /** The room's meeting id, never creating a meeting or adding a participant. */
    findMeeting: { payload: RoomRequest, success: Schema.UndefinedOr(MeetingId) },
    /** The meeting's current roster, hidden participants marked. */
    participants: { payload: MeetingRequest, success: Schema.Array(Participant) },
    /** Every speaker's final segments, once each, and each gap, in arrival order, until the meeting's session ends. */
    transcript: { payload: MeetingRequest, success: TranscriptEvent, stream: true },
  },
  properties: {},
  events: {},
});

export type Client = Service.Client<(typeof Contract)['shape']>;
