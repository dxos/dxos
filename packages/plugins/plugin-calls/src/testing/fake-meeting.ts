//
// Copyright 2026 DXOS.org
//

import {
  type RealtimeKitMeeting,
  type RealtimeKitRemoteParticipant,
  type RealtimeKitSelf,
  RealtimeKitSessionImpl,
  type RealtimeKitStats,
  type RealtimeKitStore,
  type RealtimeKitTranscript,
} from '@dxos/av';

/** In-memory {@link RealtimeKitStore}; `set` notifies at once, as RealtimeKit does for a local write. */
export class FakeStore implements RealtimeKitStore {
  readonly #data: Record<string, unknown> = {};
  readonly #listeners = new Set<() => void>();

  getAll(): Record<string, unknown> {
    return { ...this.#data };
  }

  async set(key: string, value: unknown): Promise<void> {
    this.#data[key] = value;
    this.#listeners.forEach((listener) => listener());
  }

  onChanged(callback: () => void): () => void {
    this.#listeners.add(callback);
    return () => this.#listeners.delete(callback);
  }
}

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
  #activeSpeaker = new Set<(peerId: string) => void>();
  /** The session's stores by name; a test writes into one to stand in for another participant. */
  readonly stores = new Map<string, FakeStore>();

  constructor(
    readonly meetingId = 'fake-meeting',
    selfId = 'self-peer',
    selfDevice?: string,
  ) {
    this.self = {
      id: selfId,
      customParticipantId: selfDevice,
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

  onActiveSpeaker(callback: (peerId: string) => void): () => void {
    this.#activeSpeaker.add(callback);
    return () => this.#activeSpeaker.delete(callback);
  }

  /** Opens of the session store to fail before one succeeds, as RealtimeKit fails a slow first read. */
  public failStoreOpens = 0;

  async openStore(name: string): Promise<RealtimeKitStore> {
    if (this.failStoreOpens > 0) {
      this.failStoreOpens--;
      throw new Error('store read timed out');
    }
    return this.store(name);
  }

  /** Test helper: the session's store of this name, created on first use. */
  store(name: string): FakeStore {
    let store = this.stores.get(name);
    if (!store) {
      store = new FakeStore();
      this.stores.set(name, store);
    }
    return store;
  }

  async getStats(): Promise<RealtimeKitStats> {
    return this.stats;
  }

  async leave(): Promise<void> {
    this.left = true;
    // The SDK stops what it published as it leaves, a track the caller supplied included.
    this.published.audio?.stop();
    this.published.video?.stop();
  }

  /** Test helper: replaces the remote roster and fires a media change, as RealtimeKit does. */
  setRemoteParticipants(participants: RealtimeKitRemoteParticipant[]): void {
    this.#remote = participants;
    this.#mediaChanged.forEach((callback) => callback());
  }

  emitTranscript(transcript: RealtimeKitTranscript): void {
    this.#transcript.forEach((callback) => callback(transcript));
  }

  emitActiveSpeaker(peerId: string): void {
    this.#activeSpeaker.forEach((callback) => callback(peerId));
  }

  emitRoomLeft(state: string): void {
    this.#roomLeft.forEach((callback) => callback(state));
  }

  #record(op: 'enable' | 'disable', kind: 'audio' | 'video', track?: MediaStreamTrack): void {
    // The SDK disables only while its track is live (`trackEnabled`): a track stopped first is never unpublished,
    // so peers keep showing it.
    if (op === 'disable' && this.published[kind]?.readyState === 'ended') {
      return;
    }
    if (op === 'enable' && track?.readyState === 'ended') {
      throw new Error('track ended');
    }
    this.events.push({ op, kind });
    this.published[kind] = op === 'enable' ? track : undefined;
  }
}

/** A session whose joins connect to the given meeting, or to a fresh `FakeMeeting` per token. */
export const fakeSession = (meeting?: (authToken: string) => FakeMeeting) =>
  new RealtimeKitSessionImpl(async (authToken) => meeting?.(authToken) ?? new FakeMeeting(`meeting-${authToken}`));
