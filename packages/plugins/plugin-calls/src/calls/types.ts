//
// Copyright 2025 DXOS.org
//

import { buf } from '@dxos/protocols/buf';
import {
  type ActivitySchema,
  type UserState as UserStateProto,
  UserStateSchema,
} from '@dxos/protocols/buf/dxos/edge/calls_pb';


export type UserState = buf.MessageInitShape<typeof UserStateSchema>;

export type ActivityState = buf.MessageInitShape<typeof ActivitySchema>;

export const codec = {
  encode: (message: UserState): Uint8Array => {
    return buf.toBinary(UserStateSchema, buf.create(UserStateSchema, message));
  },
  decode: (message: Uint8Array): UserStateProto => {
    return buf.fromBinary(UserStateSchema, message);
  },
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

/** Identifies a remote track by its publishing device (== swarm `UserState.id`) and kind. */
export type RemoteTrackKey = `${string}/${TrackKind}`;

export const remoteTrackKey = (deviceKey: string, kind: TrackKind): RemoteTrackKey => `${deviceKey}/${kind}`;
