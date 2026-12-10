//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import type * as Atom from 'effect/reactivity/Atom';

import { type Event } from '@dxos/async';

import type { ActivityPayload, CloseReason, MediaStats, RemoteTrackKey } from '../calls/types.ts';
import type * as CallsService from './CallsService.ts';

export type Connection = 'idle' | 'joining' | 'joined' | 'reconnecting' | 'left';

/** The device's call, as the UI renders it. */
export type MediaState = {
  /** The ECHO URI of the object the call is for. */
  roomId?: string;
  /** The RealtimeKit meeting the session is in. */
  meetingId?: string;
  connection: Connection;
  /** `ended`: RealtimeKit ended, kicked or rejected the session; `lost`: the connection failed. */
  leftReason?: CloseReason;
  audio: boolean;
  video: boolean;
  screenshare: boolean;
  /** The local speaking signal; the SDK reports remote speakers only. */
  speaking: boolean;
};

/** The device's local and remote media, as the call's tiles render it. */
export type MediaTracks = {
  audioTrack?: MediaStreamTrack;
  videoTrack?: MediaStreamTrack;
  videoStream?: MediaStream;
  screenshareTrack?: MediaStreamTrack;
  screenshareVideoStream?: MediaStream;
  /** Remote microphones, by publishing device and kind. */
  pulledAudioTracks: Record<RemoteTrackKey, MediaStreamTrack>;
  /** Remote cameras and screen shares, by publishing device and kind. */
  pulledVideoStreams: Record<RemoteTrackKey, MediaStream>;
};

/** What a participant shares about itself with the rest of the call. */
export type Presence = {
  /** The display name its tile shows. */
  name?: string;
  raisedHand?: boolean;
};

export interface Service {
  readonly state: Atom.Atom<MediaState>;
  readonly tracks: Atom.Atom<MediaTracks>;
  /** Everyone else in the joined meeting, hidden participants left out; empty outside a meeting. */
  readonly remoteParticipants: Atom.Atom<readonly CallsService.Participant[]>;
  /** Every participant's shared presence, self included, by device; empty outside a meeting. */
  readonly presence: Atom.Atom<Readonly<Record<string, Presence>>>;
  /** Call-wide values by key, last write wins; empty outside a meeting. */
  readonly activities: Atom.Atom<Readonly<Record<string, ActivityPayload>>>;
  /** The device of the remote participant RealtimeKit hears loudest. */
  readonly activeSpeaker: Atom.Atom<string | undefined>;
  /** Fires when RealtimeKit ends the session on its own; never for {@link leave}. */
  readonly closed: Event<CloseReason>;
  /** Joins the ticket's meeting with the device's SDK session. */
  join(ticket: CallsService.RoomTicket): Promise<void>;
  /** Ends the SDK session and releases the screen share. */
  leave(): Promise<void>;
  setAudio(on: boolean): Promise<void>;
  setVideo(on: boolean): Promise<void>;
  setScreenShare(on: boolean): Promise<void>;
  /** Updates this device's presence; kept across meetings and shared on each join. */
  setPresence(presence: Presence): Promise<void>;
  /**
   * Sets a call-wide value. Outside a meeting it is kept and shared on the next join, unless that meeting already has a
   * value for the key.
   */
  setActivity(key: string, payload: ActivityPayload): Promise<void>;
  /** Send-side WebRTC stats of the joined session, for the debug panel. */
  getStats(): Promise<MediaStats>;
}

/**
 * The device's half of a call: capture, published and remote tracks, over the device's SDK session. Browser only, so a
 * plain tag rather than a contract: its tracks cannot cross a wire.
 */
export const MediaService = Context.Service<Service>('@dxos/plugin-calls/MediaService');
