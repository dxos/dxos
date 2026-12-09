//
// Copyright 2026 DXOS.org
//

import {
  type RealtimeKitMeeting,
  type RealtimeKitRemoteParticipant,
  type RealtimeKitSelf,
  RealtimeKitSessionImpl,
  type RealtimeKitStats,
  type RealtimeKitTranscript,
} from '@dxos/av';

/** One publish operation, so tests can assert the exact enable/disable sequence the SDK receives. */
export type FakeMeetingEvent = { op: 'enable' | 'disable'; kind: 'audio' | 'video' | 'screenshare' };

/**
 * In-memory {@link RealtimeKitMeeting} for offline stories and headless tests: records what is published and exposes a
 * scripted remote roster, transcript and room-left state, so `MediaService` and `CallManager` run without a network.
 */
export class FakeMeeting implements RealtimeKitMeeting {
  /** Full ordered publish log, as the SDK's enable and disable calls. */
  public readonly events: FakeMeetingEvent[] = [];
  /** What is published now, by kind. */
  public readonly published: { audio?: MediaStreamTrack; video?: MediaStreamTrack } = {};
  /** Local track the SDK captures when screen share is enabled; tests may set it. */
  public screenShareLocalTrack?: MediaStreamTrack;
  public stats: RealtimeKitStats = { outbound: [] };
  public left = false;

  readonly self: RealtimeKitSelf & { screenShareTracks?: { audio?: MediaStreamTrack; video?: MediaStreamTrack } };

  #remote: RealtimeKitRemoteParticipant[] = [];
  #mediaChanged = new Set<() => void>();
  #transcript = new Set<(transcript: RealtimeKitTranscript) => void>();
  #roomLeft = new Set<(state: string) => void>();

  constructor(
    readonly meetingId = 'fake-meeting',
    selfId = 'self-peer',
  ) {
    this.self = {
      id: selfId,
      name: 'did:halo:self',
      enableAudio: async (track) => this.#record('enable', 'audio', track),
      disableAudio: () => this.#record('disable', 'audio'),
      enableVideo: async (track) => this.#record('enable', 'video', track),
      disableVideo: () => this.#record('disable', 'video'),
      enableScreenShare: async () => {
        this.events.push({ op: 'enable', kind: 'screenshare' });
        this.self.screenShareTracks = { video: this.screenShareLocalTrack };
      },
      disableScreenShare: async () => {
        this.events.push({ op: 'disable', kind: 'screenshare' });
        this.self.screenShareTracks = undefined;
      },
    };
  }

  getRemoteParticipants(): RealtimeKitRemoteParticipant[] {
    return this.#remote;
  }

  onMediaChanged(callback: () => void): () => void {
    this.#mediaChanged.add(callback);
    return () => this.#mediaChanged.delete(callback);
  }

  onTranscript(callback: (transcript: RealtimeKitTranscript) => void): () => void {
    this.#transcript.add(callback);
    return () => this.#transcript.delete(callback);
  }

  onRoomLeft(callback: (state: string) => void): () => void {
    this.#roomLeft.add(callback);
    return () => this.#roomLeft.delete(callback);
  }

  async getStats(): Promise<RealtimeKitStats> {
    return this.stats;
  }

  async leave(): Promise<void> {
    this.left = true;
  }

  /** Test helper: replaces the remote roster and fires a media change, as RealtimeKit does. */
  setRemoteParticipants(participants: RealtimeKitRemoteParticipant[]): void {
    this.#remote = participants;
    this.#mediaChanged.forEach((callback) => callback());
  }

  emitTranscript(transcript: RealtimeKitTranscript): void {
    this.#transcript.forEach((callback) => callback(transcript));
  }

  emitRoomLeft(state: string): void {
    this.#roomLeft.forEach((callback) => callback(state));
  }

  #record(op: 'enable' | 'disable', kind: 'audio' | 'video', track?: MediaStreamTrack): void {
    this.events.push({ op, kind });
    this.published[kind] = op === 'enable' ? track : undefined;
  }
}

/** A session whose joins connect to the given meeting, or to a fresh `FakeMeeting` per token. */
export const fakeSession = (meeting?: (authToken: string) => FakeMeeting) =>
  new RealtimeKitSessionImpl(async (authToken) => meeting?.(authToken) ?? new FakeMeeting(`meeting-${authToken}`));
