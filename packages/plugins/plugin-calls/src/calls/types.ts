//
// Copyright 2025 DXOS.org
//

type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** A call-wide value, as plugins write it under their own key; JSON, since the meeting's session store carries it. */
export type ActivityPayload = { readonly [key: string]: JsonValue };

/** A call-wide value in call state. */
export type ActivityState = { payload?: ActivityPayload };

/** One tile of the call grid. */
export type UserState = {
  /** The participant's device (`customParticipantId`). */
  id?: string;
  name?: string;
  joined?: boolean;
  raisedHand?: boolean;
  speaking?: boolean;
  tracks?: {
    audioEnabled?: boolean;
    videoEnabled?: boolean;
    screenshareEnabled?: boolean;
  };
};

/** The call as the UI renders it. */
export type CallState = {
  roomId?: string;
  /** This device's tiles show; set as soon as a join starts. */
  joined?: boolean;
  raisedHand?: boolean;
  speaking?: boolean;
  /** This device's tile. */
  self?: UserState;
  /** Every tile: RealtimeKit's roster with each participant's shared presence, then self. */
  users?: UserState[];
  /** Call-wide values by key, from the meeting's session store. */
  activities?: Record<string, ActivityState>;
  /** What this device publishes. */
  tracks?: UserState['tracks'];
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
