//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';

import { DeferredTask, Event, synchronized } from '@dxos/async';
import { type RealtimeKitMeeting, type RealtimeKitSessionApi, type RealtimeKitStore, SpeakingMonitor } from '@dxos/av';
import { Resource } from '@dxos/context';
import { log } from '@dxos/log';

import { CallsService, MediaService } from '#types';

import { toParticipant } from './participants.ts';
import {
  ActivityPayload,
  type CloseReason,
  type MediaStats,
  type RemoteTrackKey,
  type TrackKind,
  remoteTrackKey,
} from './types.ts';
import { getUserMediaTrack } from './util/index.ts';

/** The device's media as `CallManager`'s state and its atoms read it. */
export type LocalMediaState = {
  audioEnabled?: boolean;
  audioTrack?: MediaStreamTrack;
  videoEnabled?: boolean;
  videoTrack?: MediaStreamTrack;
  videoStream?: MediaStream;
  screenshareEnabled?: boolean;
  screenshareTrack?: MediaStreamTrack;
  screenshareVideoStream?: MediaStream;
  /** True while the SDK session is in a meeting. */
  connected?: boolean;
  /** Remote microphones, by {@link remoteTrackKey}. */
  pulledAudioTracks: Record<RemoteTrackKey, MediaStreamTrack>;
  /** Remote cameras and screenshares, by {@link remoteTrackKey}. */
  pulledVideoStreams: Record<RemoteTrackKey, MediaStream>;
  /** Everyone else in the meeting, hidden participants left out, in RealtimeKit's roster order. */
  remoteParticipants: CallsService.Participant[];
  /** Every participant's shared presence, self included, by device. */
  presence: Record<string, MediaService.Presence>;
  /** Call-wide values by key. */
  activities: Record<string, ActivityPayload>;
  /** The device of the remote participant RealtimeKit hears loudest. */
  activeSpeaker?: string;
};

/** Waits 1, 2 and 4 s between tries at opening the session store before giving up on it for this meeting. */
const STORE_OPEN_RETRY = Schedule.exponential('1 second').pipe(Schedule.upTo({ times: 3 }));

/** The RealtimeKit session store that carries presence and activities. */
export const SESSION_STORE = 'dxos-call';

/** The session store key of a device's presence. */
export const presenceKey = (device: string): string => `presence:${device}`;

/** The session store key of an activity. */
export const activityKey = (key: string): string => `activity:${key}`;

const PRESENCE_PREFIX = presenceKey('');
const isPresence = Schema.is(MediaService.Presence);
const isActivityPayload = Schema.is(ActivityPayload);
const ACTIVITY_PREFIX = activityKey('');

export type MediaServiceOptions = {
  /** The device's one SDK session, shared with the local `CallsService`. */
  session: RealtimeKitSessionApi;
  registry: Registry.AtomRegistry;
};

// TOOD(burdon): Hard coded.
const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;

/** `LeaveRoomState`s after which the meeting is gone for this participant, so rejoining would only fail again. */
const ENDED_STATES = new Set(['kicked', 'ended', 'rejected']);

/** `LeaveRoomState`s that are a lost connection, which a fresh join may recover. */
const LOST_STATES = new Set(['disconnected', 'failed']);

const INITIAL_STATE: MediaService.MediaState = {
  connection: 'idle',
  audio: false,
  video: false,
  screenshare: false,
  speaking: false,
};

/**
 * The device's half of a call: captures the microphone and camera, publishes them over the device's SDK session, and
 * keeps the remote tracks RealtimeKit delivers, keyed by each participant's device.
 */
export class MediaServiceImpl extends Resource implements MediaService.Service {
  /** Fires after every change; `CallManager` folds it into its own state. */
  public readonly stateUpdated = new Event<LocalMediaState>();
  public readonly closed = new Event<CloseReason>();

  // Kept alive: the service's own state, which a registry would otherwise drop when nothing subscribes.
  readonly state = Atom.make<MediaService.MediaState>(INITIAL_STATE).pipe(Atom.keepAlive);
  readonly tracks = Atom.make<MediaService.MediaTracks>({ pulledAudioTracks: {}, pulledVideoStreams: {} }).pipe(
    Atom.keepAlive,
  );
  readonly remoteParticipants = Atom.make<readonly CallsService.Participant[]>([]).pipe(Atom.keepAlive);
  readonly presence = Atom.make<Readonly<Record<string, MediaService.Presence>>>({}).pipe(Atom.keepAlive);
  readonly activities = Atom.make<Readonly<Record<string, ActivityPayload>>>({}).pipe(Atom.keepAlive);
  readonly activeSpeaker = Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive);

  private readonly _state: LocalMediaState = {
    pulledVideoStreams: {},
    pulledAudioTracks: {},
    remoteParticipants: [],
    presence: {},
    activities: {},
  };

  private _speakingMonitor?: SpeakingMonitor = undefined;
  private _publishTask?: DeferredTask = undefined;

  #meeting?: RealtimeKitMeeting;
  #ticket?: CallsService.RoomTicket;
  #connection: MediaService.Connection = 'idle';
  #leftReason?: CloseReason;
  #unsubscribe: (() => void)[] = [];
  /** The joined meeting's session store, once it opens. */
  #store?: RealtimeKitStore;
  /** This device's presence, shared on every join. */
  #presence: MediaService.Presence = {};
  /** Activities set outside a meeting, shared on the next join unless that meeting has its own. */
  #pendingActivities: Record<string, ActivityPayload> = {};

  /** What the session currently publishes, so only changes reach it. */
  #publishedAudio?: MediaStreamTrack;
  #publishedVideo?: MediaStreamTrack;

  constructor(private readonly _options: MediaServiceOptions) {
    super();
  }

  get isSpeaking() {
    return this._speakingMonitor?.isSpeaking;
  }

  /**
   * @internal
   */
  _getState(): LocalMediaState {
    return this._state;
  }

  protected override async _open(): Promise<void> {
    // Camera and mic start unpublished; off maps to the SDK's native disable, so no placeholder tracks exist.
    this._publishTask = new DeferredTask(this._ctx, async () => {
      await this._publishTracks();
    });
  }

  protected override async _close(): Promise<void> {
    void this._speakingMonitor?.close();
    this._state.videoTrack && this._state.videoStream?.removeTrack(this._state.videoTrack);
    this._state.audioTrack?.stop();
    this._state.videoTrack?.stop();
    this._state.screenshareTrack?.stop();
    this._publishTask = undefined;
  }

  @synchronized
  async join(ticket: CallsService.RoomTicket): Promise<void> {
    this.#unsubscribe.forEach((unsubscribe) => unsubscribe());
    this.#unsubscribe = [];
    // The session leaves the current meeting as it joins the next, so nothing of the old meeting carries over.
    this.#meeting = undefined;
    this.#clearMeetingState();
    this.#ticket = ticket;
    this.#connection = 'joining';
    this.#leftReason = undefined;
    this.#emit();
    let meeting: RealtimeKitMeeting;
    try {
      meeting = await this._options.session.join(ticket.authToken);
    } catch (error) {
      this.#ticket = undefined;
      this.#connection = 'idle';
      this.#emit();
      throw error;
    }
    this.#meeting = meeting;
    // The roster and remote tracks follow the SDK's roster events; the UI finds tracks by device and kind.
    this.#unsubscribe = [
      meeting.onMediaChanged(() => this._syncRemoteTracks()),
      meeting.onRoomLeft((state) => this.#onRoomLeft(state)),
      meeting.onActiveSpeaker((peerId) => this.#onActiveSpeaker(meeting, peerId)),
    ];
    this._state.connected = true;
    this.#connection = 'joined';
    // No event fires for participants already present when we joined.
    this._syncRemoteTracks();
    this.#emit();
    this.#schedulePublish();
    void this.#openStore(meeting).catch((err) => log.warn('session store unavailable', { err }));
  }

  @synchronized
  async leave(): Promise<void> {
    this.#unsubscribe.forEach((unsubscribe) => unsubscribe());
    this.#unsubscribe = [];
    const meeting = this.#meeting;
    this.#meeting = undefined;
    this.#ticket = undefined;
    // The session may already be in a newer meeting; only this one is left.
    if (meeting && this._options.session.meeting === meeting) {
      await this._options.session.leave();
    }
    this.#clearMeetingState();
    this.#connection = 'idle';
    this.#leftReason = undefined;
    this.#emit();
  }

  /** Drops what belongs to the meeting the device was in; the captured mic and camera stay for the next one. */
  #clearMeetingState(): void {
    this.#publishedAudio = undefined;
    this.#publishedVideo = undefined;
    this._state.connected = false;
    this._state.pulledAudioTracks = {};
    this._state.pulledVideoStreams = {};
    this._state.remoteParticipants = [];
    this._state.presence = {};
    this._state.activities = {};
    this._state.activeSpeaker = undefined;
    this.#store = undefined;
    // The display capture belonged to the session that ended, so the share ends with it rather than showing as on.
    this._state.screenshareEnabled = false;
    this._state.screenshareTrack = undefined;
    this._state.screenshareVideoStream = undefined;
  }

  async setAudio(on: boolean): Promise<void> {
    await (on ? this._turnAudioOn() : this._turnAudioOff());
  }

  async setVideo(on: boolean): Promise<void> {
    await (on ? this._turnVideoOn() : this._turnVideoOff());
  }

  async setScreenShare(on: boolean): Promise<void> {
    await (on ? this._turnScreenshareOn() : this._turnScreenshareOff());
  }

  async setPresence(presence: MediaService.Presence): Promise<void> {
    this.#presence = { ...this.#presence, ...presence };
    await this.#writePresence();
  }

  async setActivity(key: string, payload: ActivityPayload): Promise<void> {
    if (this.#store) {
      await this.#store.set(activityKey(key), payload);
    } else {
      this.#pendingActivities[key] = payload;
    }
  }

  /** Opens the meeting's session store, shares this device's presence and pending activities, and follows it. */
  async #openStore(meeting: RealtimeKitMeeting): Promise<void> {
    const store = await this.#openStoreWithRetry(meeting);
    // A leave or rejoin swapped the meeting while the store opened.
    if (this.#meeting !== meeting) {
      return;
    }
    this.#store = store;
    this.#unsubscribe.push(store.onChanged(() => this.#syncStore(store)));
    this.#syncStore(store);
    const pending = this.#pendingActivities;
    this.#pendingActivities = {};
    const existing = store.getAll();
    await Promise.all([
      this.#writePresence(),
      ...Object.entries(pending)
        .filter(([key]) => !(activityKey(key) in existing))
        .map(([key, payload]) => store.set(activityKey(key), payload)),
    ]);
  }

  /**
   * RealtimeKit's `stores.create` rejects when the store's first read takes over 3 s, which a slow connection recovers
   * from, so the open is retried while this meeting is still the device's.
   */
  #openStoreWithRetry(meeting: RealtimeKitMeeting): Promise<RealtimeKitStore> {
    return Effect.tryPromise(() => meeting.openStore(SESSION_STORE)).pipe(
      Effect.tapError((err) => Effect.sync(() => log.info('session store did not open', { err }))),
      Effect.retry({
        schedule: STORE_OPEN_RETRY,
        while: () => this.#meeting === meeting && !this._ctx.disposed,
      }),
      Effect.runPromise,
    );
  }

  async #writePresence(): Promise<void> {
    const device = this.#meeting?.self.customParticipantId;
    if (this.#store && device) {
      await this.#store.set(presenceKey(device), this.#presence);
    }
  }

  #syncStore(store: RealtimeKitStore): void {
    if (this.#store !== store) {
      return;
    }
    const presence: Record<string, MediaService.Presence> = {};
    const activities: Record<string, ActivityPayload> = {};
    for (const [key, value] of Object.entries(store.getAll())) {
      // The store holds whatever any participant wrote, so only values of the expected shape are read.
      if (key.startsWith(PRESENCE_PREFIX) && isPresence(value)) {
        presence[key.slice(PRESENCE_PREFIX.length)] = value;
      } else if (key.startsWith(ACTIVITY_PREFIX) && isActivityPayload(value)) {
        activities[key.slice(ACTIVITY_PREFIX.length)] = value;
      }
    }
    this._state.presence = presence;
    this._state.activities = activities;
    this.#emit();
  }

  /** The active speaker is a remote device; when this device or a peer outside the roster speaks, no tile rings. */
  #onActiveSpeaker(meeting: RealtimeKitMeeting, peerId: string): void {
    if (this.#meeting !== meeting) {
      return;
    }
    const device = meeting
      .getRemoteParticipants()
      .find((participant) => participant.id === peerId)?.customParticipantId;
    if (device === this._state.activeSpeaker) {
      return;
    }
    this._state.activeSpeaker = device;
    this.#emit();
  }

  async getStats(): Promise<MediaStats> {
    return (await this.#meeting?.getStats()) ?? { outbound: [] };
  }

  private async _turnVideoOn(): Promise<void> {
    // Acquired before any state changes, so a busy or denied camera leaves the previous self-view and state intact.
    const nextTrack = await getUserMediaTrack('videoinput', { width: VIDEO_WIDTH, height: VIDEO_HEIGHT });
    this._state.videoTrack?.stop();
    this._state.videoTrack = nextTrack;
    // A new `MediaStream` reference makes the self-view rebind to the new track.
    this._state.videoStream = new MediaStream([nextTrack]);
    this._state.videoEnabled = true;
    this.#emit();
    this.#schedulePublish();
  }

  private async _turnVideoOff(): Promise<void> {
    this._state.videoTrack?.stop();
    this._state.videoTrack = undefined;
    // Dropping the stream blanks the tile rather than freezing it on the last frame.
    this._state.videoStream = undefined;
    this._state.videoEnabled = false;
    this.#emit();
    this.#schedulePublish();
  }

  private async _turnAudioOn(): Promise<void> {
    void this._speakingMonitor?.close();
    // Acquired before `audioEnabled` flips, so a denied capture never leaves the state enabled without a track.
    const audioTrack = await getUserMediaTrack('audioinput', {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      sampleRate: 16_000,
    });
    this._state.audioTrack = audioTrack;
    this._state.audioEnabled = true;
    this.#emit();
    this.#schedulePublish();
    this._speakingMonitor = new SpeakingMonitor(audioTrack);
    this._speakingMonitor.speakingChanged.on(this._ctx, () => this.#emit());
    void this._speakingMonitor.open();
  }

  private async _turnAudioOff(): Promise<void> {
    void this._speakingMonitor?.close();
    this._speakingMonitor = undefined;
    this._state.audioEnabled = false;
    this._state.audioTrack?.stop();
    this._state.audioTrack = undefined;
    this.#emit();
    this.#schedulePublish();
  }

  private async _turnScreenshareOn(): Promise<void> {
    const self = this.#meeting?.self;
    if (!self) {
      return;
    }
    // The SDK captures the display itself; its local track is the sharer's own self-view.
    await self.enableScreenShare();
    const localTrack = self.screenShareTracks?.video;
    this._state.screenshareTrack = localTrack;
    this._state.screenshareVideoStream = localTrack ? new MediaStream([localTrack]) : undefined;
    this._state.screenshareEnabled = true;
    this.#emit();
  }

  private async _turnScreenshareOff(): Promise<void> {
    await this.#meeting?.self.disableScreenShare();
    this._state.screenshareTrack = undefined;
    this._state.screenshareVideoStream = undefined;
    this._state.screenshareEnabled = false;
    this.#emit();
  }

  /** Nothing publishes outside a session; the next join publishes whatever the state holds then. */
  #schedulePublish(): void {
    this._publishTask?.schedule();
  }

  #onRoomLeft(state: string): void {
    log.info('realtimekit left the room', { state });
    const reason: CloseReason | undefined = ENDED_STATES.has(state)
      ? 'ended'
      : LOST_STATES.has(state)
        ? 'lost'
        : undefined;
    if (!reason) {
      return;
    }
    this.#connection = 'left';
    this.#leftReason = reason;
    this.#emit();
    this.closed.emit(reason);
  }

  #emit(): void {
    const state = this._state;
    this._options.registry.set(this.state, {
      roomId: this.#ticket?.roomId,
      meetingId: CallsService.toMeetingId(this.#meeting?.meetingId),
      connection: this.#connection,
      leftReason: this.#leftReason,
      audio: state.audioEnabled ?? false,
      video: state.videoEnabled ?? false,
      screenshare: state.screenshareEnabled ?? false,
      speaking: this.isSpeaking ?? false,
    });
    this._options.registry.set(this.tracks, {
      audioTrack: state.audioTrack,
      videoTrack: state.videoTrack,
      videoStream: state.videoStream,
      screenshareTrack: state.screenshareTrack,
      screenshareVideoStream: state.screenshareVideoStream,
      pulledAudioTracks: state.pulledAudioTracks,
      pulledVideoStreams: state.pulledVideoStreams,
    });
    this._options.registry.set(this.remoteParticipants, state.remoteParticipants);
    this._options.registry.set(this.presence, state.presence);
    this._options.registry.set(this.activities, state.activities);
    this._options.registry.set(this.activeSpeaker, state.activeSpeaker);
    this.stateUpdated.emit(state);
  }

  /**
   * Rebuilds the remote roster and the remote-track cache, keyed by publishing device and kind, from the SDK's roster.
   * Synchronous, so it runs atomically against `leave`.
   */
  private _syncRemoteTracks(): void {
    const meeting = this.#meeting;
    if (!meeting) {
      return;
    }

    // An unchanged video track keeps its `MediaStream` wrapper: the UI binds `srcObject` to it, and a new one flickers.
    const pulledVideoStreams: Record<RemoteTrackKey, MediaStream> = {};
    const pulledAudioTracks: Record<RemoteTrackKey, MediaStreamTrack> = {};
    let changed = false;
    const add = (deviceKey: string, kind: TrackKind, track: MediaStreamTrack | undefined): void => {
      if (!track || track.readyState === 'ended') {
        return;
      }
      const key = remoteTrackKey(deviceKey, kind);
      if (kind === 'audio') {
        pulledAudioTracks[key] = track;
        changed ||= this._state.pulledAudioTracks[key] !== track;
      } else {
        const existing = this._state.pulledVideoStreams[key];
        if (existing?.getVideoTracks()[0] === track) {
          pulledVideoStreams[key] = existing;
        } else {
          pulledVideoStreams[key] = new MediaStream([track]);
          changed = true;
        }
      }
    };
    const remoteParticipants: CallsService.Participant[] = [];
    for (const participant of meeting.getRemoteParticipants()) {
      // Tracks are keyed by device, which the tiles are named by.
      const deviceKey = participant.customParticipantId;
      if (!deviceKey) {
        continue;
      }
      const entry = toParticipant(participant, deviceKey);
      if (!entry.hidden) {
        remoteParticipants.push(entry);
      }
      add(deviceKey, 'video', participant.videoTrack);
      add(deviceKey, 'audio', participant.audioTrack);
      add(deviceKey, 'screenshare', participant.screenShareTracks?.video);
    }
    changed ||=
      Object.keys(pulledVideoStreams).length !== Object.keys(this._state.pulledVideoStreams).length ||
      Object.keys(pulledAudioTracks).length !== Object.keys(this._state.pulledAudioTracks).length;
    // An unchanged roster keeps its array, so the grid does not re-render on every track event.
    if (!sameParticipants(remoteParticipants, this._state.remoteParticipants)) {
      this._state.remoteParticipants = remoteParticipants;
      changed = true;
    }
    if (
      this._state.activeSpeaker !== undefined &&
      !remoteParticipants.some(({ device }) => device === this._state.activeSpeaker)
    ) {
      this._state.activeSpeaker = undefined;
      changed = true;
    }

    this._state.pulledVideoStreams = pulledVideoStreams;
    this._state.pulledAudioTracks = pulledAudioTracks;

    if (changed) {
      this.#emit();
    }
  }

  /**
   * Publishes what is enabled and unpublishes what is not, sending only changes. A replaced track is unpublished
   * before the new one goes out: RealtimeKit handles a swap while enabled unreliably (remote peers freeze).
   */
  private async _publishTracks(): Promise<void> {
    const meeting = this.#meeting;
    if (!meeting) {
      return;
    }

    const audio = this._state.audioEnabled ? this._state.audioTrack : undefined;
    const video = this._state.videoEnabled ? this._state.videoTrack : undefined;
    const setAudio = async (track: MediaStreamTrack | undefined) => {
      await (track ? meeting.self.enableAudio(track) : meeting.self.disableAudio());
    };
    const setVideo = async (track: MediaStreamTrack | undefined) => {
      await (track ? meeting.self.enableVideo(track) : meeting.self.disableVideo());
    };
    await Promise.all([
      audio !== this.#publishedAudio &&
        this.#publish(meeting, audio, this.#publishedAudio, setAudio).then(() => {
          // A publish to a meeting the device has since left must not mark the track published on the next one.
          if (this.#meeting === meeting) {
            this.#publishedAudio = audio;
          }
        }),
      video !== this.#publishedVideo &&
        this.#publish(meeting, video, this.#publishedVideo, setVideo).then(() => {
          if (this.#meeting === meeting) {
            this.#publishedVideo = video;
          }
        }),
    ]).catch((err) => log.warn('failed to publish tracks', { err }));
  }

  async #publish(
    meeting: RealtimeKitMeeting,
    track: MediaStreamTrack | undefined,
    published: MediaStreamTrack | undefined,
    set: (track: MediaStreamTrack | undefined) => Promise<void>,
  ): Promise<void> {
    if (track && published) {
      await set(undefined);
    }
    // A leave or rejoin swapped the meeting meanwhile; the new one publishes for itself on join.
    if (this.#meeting === meeting) {
      await set(track);
    }
  }
}

const PARTICIPANT_FIELDS = [
  'identity',
  'device',
  'host',
  'hidden',
  'audio',
  'video',
  'screenshare',
] as const satisfies readonly (keyof CallsService.Participant)[];

const sameParticipants = (
  next: readonly CallsService.Participant[],
  current: readonly CallsService.Participant[],
): boolean =>
  next.length === current.length &&
  next.every((participant, index) => PARTICIPANT_FIELDS.every((field) => participant[field] === current[index][field]));
