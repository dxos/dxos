//
// Copyright 2026 DXOS.org
//

// The subset of the `@cloudflare/realtimekit` SDK that calls and transcription use, so each can be tested offline.

export interface RealtimeKitSelf {
  /** This connection's peer id; transcripts name the peer that spoke. */
  readonly id: string;
  /** The label this device joined with (its device key in a call). */
  readonly customParticipantId?: string;
  /** The participant name, which calls-service sets to the verified identity DID. */
  readonly name?: string;
  readonly audioEnabled?: boolean;
  readonly videoEnabled?: boolean;
  readonly screenShareEnabled?: boolean;
  /** Publish the local mic. RealtimeKit accepts an already-captured track (no double capture). */
  enableAudio(customTrack?: MediaStreamTrack): Promise<void>;
  disableAudio(): Promise<void> | void;
  enableVideo(customTrack?: MediaStreamTrack): Promise<void>;
  disableVideo(): Promise<void> | void;
  /** Unlike {@link enableVideo}, RealtimeKit captures the display itself and exposes it on {@link screenShareTracks}. */
  enableScreenShare(): Promise<void>;
  disableScreenShare(): Promise<void>;
  readonly screenShareTracks?: { audio?: MediaStreamTrack; video?: MediaStreamTrack };
}

export interface RealtimeKitRemoteParticipant {
  /** This connection's peer id, which {@link RealtimeKitMeeting.onActiveSpeaker} names. */
  id?: string;
  /** The label the participant chose when it joined (its device key in a call); not verified, so never trust it. */
  customParticipantId?: string;
  /** The participant name, which calls-service sets to the verified identity DID. */
  name?: string;
  isHost?: boolean;
  audioEnabled?: boolean;
  videoEnabled?: boolean;
  screenShareEnabled?: boolean;
  /** A hidden participant, such as an agent, is never shown in the roster. */
  flags?: { hiddenParticipant?: boolean };
  audioTrack?: MediaStreamTrack;
  videoTrack?: MediaStreamTrack;
  /** Screenshare is a distinct track pair in RealtimeKit, not the camera `videoTrack`. */
  screenShareTracks?: { audio?: MediaStreamTrack; video?: MediaStreamTrack };
}

/** Native transcription segment as delivered by RealtimeKit's `meeting.ai`. */
export interface RealtimeKitTranscript {
  /** The segment's id; a partial and its final share it. */
  id: string;
  /** The speaker's participant name, which calls-service sets to the verified identity DID. */
  name: string;
  /** The speaker's client-supplied label; never used to attribute speech. */
  customParticipantId?: string;
  peerId: string;
  transcript: string;
  isPartialTranscript: boolean;
  /** When RealtimeKit received the segment. */
  date: Date;
}

/**
 * A key/value store shared by everyone in the meeting's session; RealtimeKit keeps it for the session's lifetime, so a
 * late joiner reads what was written before it joined. Values must be JSON.
 */
export interface RealtimeKitStore {
  getAll(): Record<string, unknown>;
  set(key: string, value: unknown): Promise<void>;
  /** Fires, with no payload, when any key changes, locally or remotely. Returns an unsubscribe. */
  onChanged(callback: () => void): () => void;
}

/** WebRTC send-side stats for each locally-published track. */
export type RealtimeKitStats = { outbound: { kind: string; stats: Record<string, unknown> }[] };

export interface RealtimeKitMeeting {
  /** The RealtimeKit meeting this session joined. */
  readonly meetingId: string;
  readonly self: RealtimeKitSelf;
  /** Currently-joined remote participants. */
  getRemoteParticipants(): RealtimeKitRemoteParticipant[];
  /** Fires, with no payload, when a participant joins or leaves or changes a track. Returns an unsubscribe. */
  onMediaChanged(callback: () => void): () => void;
  /** Subscribe to native transcription events; returns an unsubscribe. */
  onTranscript(callback: (transcript: RealtimeKitTranscript) => void): () => void;
  /** Fires with the peer id of the remote participant RealtimeKit hears loudest. Returns an unsubscribe. */
  onActiveSpeaker(callback: (peerId: string) => void): () => void;
  /** Opens the session's store of this name, creating it on first use. */
  openStore(name: string): Promise<RealtimeKitStore>;
  /** Subscribe to RealtimeKit leaving the room on its own (`LeaveRoomState`); returns an unsubscribe. */
  onRoomLeft(callback: (state: string) => void): () => void;
  getStats(): Promise<RealtimeKitStats>;
  leave(): Promise<void>;
}

/** Joins a RealtimeKit meeting with a participant token minted by calls-service. */
export type ConnectRealtimeKit = (authToken: string) => Promise<RealtimeKitMeeting>;

/** Loads the SDK ahead of a session, which otherwise loads it on connecting. */
export const preloadRealtimeKit = async (): Promise<void> => {
  await import('@cloudflare/realtimekit');
};

/** Binds {@link RealtimeKitMeeting} to the real SDK, imported lazily so it loads only when a session starts. */
export const connectRealtimeKit: ConnectRealtimeKit = async (authToken) => {
  const { default: RealtimeKitClient } = await import('@cloudflare/realtimekit');
  // No auto-capture: the caller owns capture.
  const meeting = await RealtimeKitClient.init({ authToken, defaults: { audio: false, video: false } });
  // `init` only prepares the client; `join` connects.
  await meeting.join();
  return {
    meetingId: meeting.meta.meetingId,
    self: meeting.self,
    getRemoteParticipants: () => meeting.participants.joined.toArray(),
    onMediaChanged: (callback) => {
      // Per-participant media events too: a track can be swapped while its participant stays in the roster.
      const joined = meeting.participants.joined;
      const mediaEvents = ['videoUpdate', 'audioUpdate', 'screenShareUpdate'] as const;
      type JoinedParticipant = ReturnType<typeof joined.toArray>[number];
      const attach = (participant: JoinedParticipant) =>
        mediaEvents.forEach((event) => participant.on(event, callback));
      const detach = (participant: JoinedParticipant) =>
        mediaEvents.forEach((event) => participant.off(event, callback));
      joined.toArray().forEach(attach);
      const onJoined = (participant: JoinedParticipant) => {
        attach(participant);
        callback();
      };
      const onLeft = (participant: JoinedParticipant) => {
        detach(participant);
        callback();
      };
      joined.on('participantJoined', onJoined);
      joined.on('participantLeft', onLeft);
      return () => {
        joined.toArray().forEach(detach);
        joined.off('participantJoined', onJoined);
        joined.off('participantLeft', onLeft);
      };
    },
    onTranscript: (callback) => {
      meeting.ai.on('transcript', callback);
      return () => meeting.ai.off('transcript', callback);
    },
    onActiveSpeaker: (callback) => {
      const listener = ({ peerId }: { peerId: string }) => callback(peerId);
      meeting.participants.on('activeSpeaker', listener);
      return () => meeting.participants.off('activeSpeaker', listener);
    },
    openStore: async (name) => {
      const store = await meeting.stores.create(name);
      return {
        getAll: () => store.getAll(),
        // Synced to the session and, unlike the SDK's default, notified locally too, so this device's view follows its own writes.
        set: (key, value) => store.set(key, value, true, true),
        onChanged: (callback) => {
          const listener = () => callback();
          store.subscribe('*', listener);
          return () => store.unsubscribe('*', listener);
        },
      };
    },
    onRoomLeft: (callback) => {
      const listener = ({ state }: { state: string }) => callback(state);
      meeting.self.on('roomLeft', listener);
      return () => meeting.self.off('roomLeft', listener);
    },
    getStats: async () => {
      // Only local producers expose `getStats()` publicly.
      const outbound = await Promise.all(
        meeting.self.producers.map(async (producer) => {
          const stats: Record<string, unknown> = {};
          (await producer.getStats()).forEach((entry, id) => {
            stats[id] = entry;
          });
          return { kind: producer.kind, stats };
        }),
      );
      return { outbound };
    },
    leave: () => meeting.leave(),
  };
};
