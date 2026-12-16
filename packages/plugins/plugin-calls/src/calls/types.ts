//
// Copyright 2025 DXOS.org
//

import * as Schema from 'effect/Schema';

/** A call-wide value, as plugins write it under their own key; JSON, since the meeting's session store carries it. */
export const ActivityPayload = Schema.JsonObject;
export type ActivityPayload = Schema.Schema.Type<typeof ActivityPayload>;

/** What a participant publishes. */
export const Tracks = Schema.Struct({
  audioEnabled: Schema.optional(Schema.Boolean),
  videoEnabled: Schema.optional(Schema.Boolean),
  screenshareEnabled: Schema.optional(Schema.Boolean),
});
export type Tracks = Schema.Schema.Type<typeof Tracks>;

/**
 * The meeting's agent this device expects to join or leave the call: its listener was started or stopped here, and
 * RealtimeKit's roster has not caught up yet.
 */
export const AgentTransition = Schema.Literals(['joining', 'leaving']);
export type AgentTransition = Schema.Schema.Type<typeof AgentTransition>;

/** An expectation `CallManager.expectAgent` set; `cancel` clears it unless a later one replaced it. */
export type AgentExpectation = { readonly cancel: () => void };

/** One tile of the call grid. */
export const UserState = Schema.Struct({
  /** The participant's device (`customParticipantId`). */
  id: Schema.String,
  name: Schema.optional(Schema.String),
  /** Identity DID of a remote participant, as calls-service verified it; absent for self and the agent. */
  did: Schema.optional(Schema.String),
  /** Hex identity key of the real peer a simulated participant stands in for. */
  identityKey: Schema.optional(Schema.String),
  raisedHand: Schema.optional(Schema.Boolean),
  speaking: Schema.optional(Schema.Boolean),
  tracks: Schema.optional(Tracks),
  /** The agent's tile while this device expects it to join or leave (see `CallManager.expectAgent`). */
  transition: Schema.optional(AgentTransition),
});
export type UserState = Schema.Schema.Type<typeof UserState>;

/** The call as the UI renders it. */
export type CallState = {
  roomId?: string;
  /** This device's tiles show; set as soon as a join starts. */
  joined?: boolean;
  raisedHand?: boolean;
  /** This device's tile. */
  self?: UserState;
  /** Every tile: RealtimeKit's roster with each participant's shared presence, then self. */
  users?: UserState[];
  /** Call-wide values by key, from the meeting's session store. */
  activities?: Record<string, ActivityPayload>;
};

/** A kind of media a participant publishes; screenshare is its own kind, separate from the camera's video. */
export type TrackKind = 'audio' | 'video' | 'screenshare';

/**
 * Why RealtimeKit ended a session it was asked to keep: `ended` when the meeting was closed or this participant
 * removed, `lost` when the connection failed and a rejoin may succeed.
 */
export type CloseReason = 'ended' | 'lost';

/** WebRTC send-side stats for each locally published track, for the debug panel. */
export type MediaStats = { outbound: Array<{ kind: string; stats: Record<string, unknown> }> };

/** Identifies a remote track by its publishing device (`customParticipantId`) and kind. */
export type RemoteTrackKey = `${string}/${TrackKind}`;

export const remoteTrackKey = (deviceKey: string, kind: TrackKind): RemoteTrackKey => `${deviceKey}/${kind}`;
