//
// Copyright 2026 DXOS.org
//

import type * as Types from 'effect/Types';

import { Event } from '@dxos/async';
import { SpeakingMonitor } from '@dxos/av';
import { Resource } from '@dxos/context';
import { log } from '@dxos/log';

import { CallsService } from '#types';

import { type GlobalState } from './call-manager.ts';
import { type RemoteTrackKey, type Tracks, type UserState, remoteTrackKey } from './types.ts';

export type SimulatedParticipantProps = {
  /** Display name on the participant's tile. */
  name: string;
  /** Video file (WebM in Chromium) whose picture and sound are the participant's camera and microphone. */
  src: string;
  /** A screen recording the participant shares from `start` seconds on the conversation clock. */
  screenshare?: { src: string; start: number };
  /**
   * Shows an agent visualization driven by the file's sound instead of its picture, so `src` can be audio only (an
   * agent's synthesized voice): `true` for the default look, or a visualization id and config overrides.
   */
  avatar?: boolean | SimulatedAvatar;
  /** Joins as the meeting's agent: its tile shows the agent's logo, and `src` supplies only its voice. */
  agent?: boolean;
  /** Hex identity key of a real peer the participant stands in for, so its tile can go to or follow them. */
  identityKey?: string;
};

/** An agent visualization (by id, from react-ui-experimental's `Avatar`) and overrides of its defaults. */
export type SimulatedAvatar = { visualization: string; config?: Record<string, number | string> };

/**
 * Renders a participant's avatar from its voice track. The caller supplies it, so this plugin does not depend on the
 * experimental visualizations and their 3D libraries (stories pass one built on them).
 */
export type SimulatedAvatarRenderer = (
  context: AudioContext,
  track: MediaStreamTrack,
  avatar: SimulatedAvatar,
) => Promise<{ stream: MediaStream; close: () => void }>;

/** The simulation at one moment: an immutable value the call state is computed from. */
export type SimulatedCall = {
  /** Whether the local user has joined; until then no simulated tile shows. */
  joined: boolean;
  /** The participants' tiles, each speaking as its file sounds now. */
  users: readonly UserState[];
  /** Their cameras and screen shares, keyed as a transport keys pulled tracks. */
  pulledVideoStreams: Readonly<Record<RemoteTrackKey, MediaStream>>;
  pulledAudioTracks: Readonly<Record<RemoteTrackKey, MediaStreamTrack>>;
};

/** A participant added to a running simulation (see {@link CallSimulation.add}), for whoever plays it. */
export type SimulatedParticipantHandle = {
  /** The participant's tile and track key. */
  id: string;
  /** Plays the file from the top; nothing when it already plays, as after the simulation's own join. */
  play(): Promise<void>;
  /** Stops the file where it is: the participant stays in the call, silent and on that frame. */
  pause(): void;
  /** Takes the participant out of the call and releases its file. */
  remove(): Promise<void>;
};

/** One spoken line of a scripted conversation, timed in seconds from the top of the participants' files. */
export type SimulatedUtterance = {
  /** Display name of whoever speaks the line, local user included. */
  speaker: string;
  start: number;
  text: string;
};

type SimulatedParticipant = {
  user: UserState;
  videoTrackName: RemoteTrackKey;
  audioTrackName: RemoteTrackKey;
  video: HTMLVideoElement;
  stream: MediaStream;
  audioTrack: MediaStreamTrack;
  monitor: SpeakingMonitor;
  avatar?: { stream: MediaStream; close: () => void };
  screenshare?: {
    start: number;
    trackName: RemoteTrackKey;
    video: HTMLVideoElement;
    stream: MediaStream;
    on: boolean;
    /** The participant's own track record, whose `screenshareEnabled` the call reads. */
    tracks: Types.Mutable<Tracks>;
  };
};

const CLOCK_INTERVAL = 100;

/** Marks a simulated participant's id, which is numbered from zero in every simulation. */
const SIMULATED_ID_TAG = 'simulated-';

/** Whether `id` is a simulated participant's, an agent's included. */
export const isSimulatedId = (id: string): boolean =>
  id.startsWith(SIMULATED_ID_TAG) || id.startsWith(`${CallsService.AGENT_ID_PREFIX}${SIMULATED_ID_TAG}`);

/**
 * Participants with no network peer, whose camera and microphone are played from video files.
 * Stands in for RealtimeKit in stories, tests and demo recordings, where no EDGE is reachable:
 * the manager merges each {@link CallSimulation.snapshot} into its call state as if their tracks had been pulled.
 */
export class CallSimulation extends Resource {
  /** Fires when {@link snapshot} would change: the local user joins or leaves, or a participant starts or stops speaking or sharing. */
  public readonly changed = new Event<void>();
  /** Fires as each scripted line starts playing, standing in for live transcription. */
  public readonly spoke = new Event<SimulatedUtterance>();

  readonly #props: SimulatedParticipantProps[];
  readonly #transcript: SimulatedUtterance[];
  readonly #renderAvatar?: SimulatedAvatarRenderer;
  readonly #participants: SimulatedParticipant[] = [];
  readonly #audioContext = new AudioContext();
  /** Kept here rather than in the manager, whose joined state would open a RealtimeKit session. */
  #joined = false;
  /** Numbers participants over the simulation's life, so one added after another left never takes its id. */
  #nextIndex = 0;
  #clock?: ReturnType<typeof setInterval>;

  constructor(
    participants: SimulatedParticipantProps[],
    transcript: SimulatedUtterance[] = [],
    renderAvatar?: SimulatedAvatarRenderer,
  ) {
    super();
    this.#props = participants;
    this.#transcript = [...transcript].sort((a, b) => a.start - b.start);
    this.#renderAvatar = renderAvatar;
  }

  protected override async _open(): Promise<void> {
    // A failed open is never closed and the manager never stores it, so it releases what it loaded itself.
    try {
      for (const props of this.#props) {
        this.#participants.push(await this.#load(this.#nextIndex++, props));
      }
    } catch (err) {
      await this.#release();
      throw err;
    }
  }

  protected override async _close(): Promise<void> {
    await this.#release();
  }

  async #release(): Promise<void> {
    this.#stopClock();
    for (const participant of this.#participants) {
      await this.#releaseParticipant(participant);
    }
    this.#participants.length = 0;
    await this.#audioContext.close();
  }

  async #releaseParticipant({
    video,
    stream,
    audioTrack,
    monitor,
    avatar,
    screenshare,
  }: SimulatedParticipant): Promise<void> {
    await monitor.close();
    avatar?.close();
    audioTrack.stop();
    for (const { stream: tracks, video: player } of [{ stream, video }, ...(screenshare ? [screenshare] : [])]) {
      tracks.getTracks().forEach((track) => track.stop());
      player.pause();
      player.remove();
    }
  }

  /**
   * Adds a participant while the simulation runs, paused on its first frame: the simulation's next {@link join} plays
   * it with the others, and its handle plays it alone when it arrives after that. A `screenshare` of a participant
   * added after the join is never started: only that join's clock schedules screenshares.
   */
  async add(props: SimulatedParticipantProps): Promise<SimulatedParticipantHandle> {
    const participant = await this.#load(this.#nextIndex++, props);
    this.#participants.push(participant);
    this.changed.emit();
    const { video } = participant;
    return {
      id: participant.user.id,
      play: async () => {
        if (!video.paused) {
          return;
        }
        finished.delete(video);
        await this.#audioContext.resume();
        video.currentTime = 0;
        await video.play();
      },
      pause: () => video.pause(),
      remove: async () => {
        const index = this.#participants.indexOf(participant);
        // Already released when the simulation closed first.
        if (index < 0) {
          return;
        }
        this.#participants.splice(index, 1);
        await this.#releaseParticipant(participant);
        this.changed.emit();
      },
    };
  }

  /** Joins the local user and plays every participant's file from the top, so a scripted conversation starts on one cue. */
  async join(): Promise<void> {
    this.#joined = true;
    // It waits for a gesture where the browser demands one, which a call with nothing to play has no need of.
    if (this.#participants.length > 0) {
      await this.#audioContext.resume();
    }
    await Promise.all(
      this.#participants.map(({ video }) => {
        finished.delete(video);
        video.currentTime = 0;
        return video.play();
      }),
    );
    this.#startClock();
    this.changed.emit();
  }

  leave(): void {
    this.#joined = false;
    this.#stopClock();
    for (const { screenshare } of this.#participants) {
      if (screenshare) {
        this.#share(screenshare, false);
      }
    }
    this.changed.emit();
  }

  /** Starts or stops a participant's screenshare; the grid shows its tile while `screenshareEnabled` is set. */
  #share(screenshare: NonNullable<SimulatedParticipant['screenshare']>, on: boolean): void {
    screenshare.on = on;
    screenshare.tracks.screenshareEnabled = on;
    if (on) {
      screenshare.video.currentTime = 0;
      void screenshare.video.play();
    } else {
      screenshare.video.pause();
    }
    this.changed.emit();
  }

  /**
   * Emits each line, and starts each screenshare, once the files reach its start; the furthest-along playing file is
   * the clock, so both stay on the audio. Once every file has ended, the clock runs on in real time, so events timed
   * past the files' end still fire.
   */
  #startClock(): void {
    this.#stopClock();
    const players = this.#participants.map(({ video }) => video);
    const shares = this.#participants.flatMap(({ screenshare }) => (screenshare ? [screenshare] : []));
    if (players.length === 0 || (this.#transcript.length === 0 && shares.length === 0)) {
      return;
    }

    let position = 0;
    let sampledAt = performance.now();
    const now = () => {
      // A finished player loops its last frame, so only the ones still playing through count.
      const playing = players.filter((video) => !video.paused && !finished.has(video));
      if (playing.length === 0) {
        return position + (performance.now() - sampledAt) / 1_000;
      }
      position = Math.max(...playing.map((video) => video.currentTime));
      sampledAt = performance.now();
      return position;
    };

    let next = 0;
    this.#clock = setInterval(() => {
      const time = now();
      while (next < this.#transcript.length && time >= this.#transcript[next].start) {
        this.spoke.emit(this.#transcript[next++]);
      }
      for (const share of shares) {
        if (!share.on && time >= share.start) {
          this.#share(share, true);
        }
      }
      if (next >= this.#transcript.length && shares.every(({ on }) => on)) {
        this.#stopClock();
      }
    }, CLOCK_INTERVAL);
  }

  #stopClock(): void {
    clearInterval(this.#clock);
    this.#clock = undefined;
  }

  /** What the simulation shows now, copied out of the participants it changes in place. */
  snapshot(): SimulatedCall {
    const pulledVideoStreams: Record<RemoteTrackKey, MediaStream> = {};
    const pulledAudioTracks: Record<RemoteTrackKey, MediaStreamTrack> = {};
    for (const { videoTrackName, audioTrackName, stream, audioTrack, screenshare } of this.#participants) {
      pulledVideoStreams[videoTrackName] = stream;
      pulledAudioTracks[audioTrackName] = audioTrack;
      if (screenshare) {
        pulledVideoStreams[screenshare.trackName] = screenshare.stream;
      }
    }
    return {
      joined: this.#joined,
      users: this.#participants.map(({ user, monitor }) => ({
        ...user,
        speaking: monitor.isSpeaking,
        tracks: user.tracks && { ...user.tracks },
      })),
      pulledVideoStreams,
      pulledAudioTracks,
    };
  }

  async #load(
    index: number,
    { name, src, screenshare: share, avatar: avatarOptions, agent, identityKey }: SimulatedParticipantProps,
  ): Promise<SimulatedParticipant> {
    const { video, videoTrack, audioTrack } = await loadMediaFile(this.#audioContext, src);
    holdLastFrame(video);
    if (avatarOptions && !this.#renderAvatar) {
      log.warn("no avatar renderer; showing the file's picture", { name });
    }
    const avatar =
      avatarOptions && this.#renderAvatar
        ? await this.#renderAvatar(
            this.#audioContext,
            audioTrack,
            avatarOptions === true ? DEFAULT_AVATAR : avatarOptions,
          )
        : undefined;
    const stream = avatar?.stream ?? new MediaStream(videoTrack ? [videoTrack] : []);

    const monitor = new SpeakingMonitor(audioTrack);
    monitor.speakingChanged.on(this._ctx, () => this.changed.emit());
    await monitor.open();

    const id = `${agent ? CallsService.AGENT_ID_PREFIX : ''}${SIMULATED_ID_TAG}${index}`;
    // Keyed as a transport would key the participant's tracks: by its id (a device key for a real peer) and kind.
    const videoTrackName = remoteTrackKey(id, 'video');
    const audioTrackName = remoteTrackKey(id, 'audio');
    const screenshareTrackName = remoteTrackKey(id, 'screenshare');
    const tracks: Types.Mutable<Tracks> = {
      videoEnabled: !agent,
      audioEnabled: true,
      ...(share ? { screenshareEnabled: false } : {}),
    };
    const screenshare = share && {
      start: share.start,
      trackName: screenshareTrackName,
      on: false,
      tracks,
      ...(await loadMediaFile(this.#audioContext, share.src).then(
        ({ video: screen, videoTrack: screenTrack }) => {
          holdLastFrame(screen);
          return { video: screen, stream: new MediaStream(screenTrack ? [screenTrack] : []) };
        },
        async (err) => {
          // This participant is not in the list yet, so the open's rollback would miss its camera and monitor.
          await monitor.close();
          avatar?.close();
          stream.getTracks().forEach((track) => track.stop());
          audioTrack.stop();
          video.pause();
          video.remove();
          throw err;
        },
      )),
    };
    const user: UserState = {
      id,
      name,
      ...(identityKey && !agent && { identityKey }),
      raisedHand: false,
      speaking: false,
      tracks,
    };

    return { user, videoTrackName, audioTrackName, video, stream, audioTrack, monitor, avatar, screenshare };
  }
}

/**
 * Adds a simulation's participants to the call (only once the local user has joined) and their media to the pulled
 * tracks.
 */
export const mergeSimulation = (
  state: GlobalState,
  simulated: SimulatedCall,
  self: UserState | undefined,
): GlobalState => ({
  ...state,
  call:
    simulated.joined && self
      ? { ...state.call, joined: true, self, users: [...simulated.users, self] }
      : { ...state.call, users: [] },
  tracks: {
    ...state.tracks,
    pulledVideoStreams: { ...state.tracks.pulledVideoStreams, ...simulated.pulledVideoStreams },
    pulledAudioTracks: { ...state.tracks.pulledAudioTracks, ...simulated.pulledAudioTracks },
  },
});

const DEFAULT_AVATAR: SimulatedAvatar = { visualization: 'orb' };

/** Players that have reached their end and now loop their last frame. */
const finished = new WeakSet<HTMLVideoElement>();

/**
 * A player that reaches its end ends the stream it was capturing, and its tile goes black for good, so it never does:
 * within half a second of the end it jumps back to loop that last stretch, a near-still picture that keeps arriving.
 * `timeupdate` fires at least every quarter-second, inside that margin.
 */
export const holdLastFrame = (video: HTMLVideoElement) =>
  video.addEventListener('timeupdate', () => {
    if (Number.isFinite(video.duration) && video.currentTime >= video.duration - 0.5) {
      finished.add(video);
      video.currentTime = Math.max(0, video.duration - 1);
    }
  });

/**
 * Loads a video file into a hidden, paused player and returns its picture and sound as tracks.
 * Sound goes to the track only, which the call plays like any other audio; the player itself stays silent.
 */
export const loadMediaFile = async (
  audioContext: AudioContext,
  src: string,
): Promise<{ video: HTMLVideoElement; videoTrack?: MediaStreamTrack; audioTrack: MediaStreamTrack }> => {
  const video = document.createElement('video');
  video.src = src;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  // Off screen rather than detached: a detached element's captured stream stops producing frames.
  video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;';
  document.body.appendChild(video);
  await new Promise<void>((resolve, reject) => {
    video.addEventListener('loadeddata', () => resolve(), { once: true });
    video.addEventListener(
      'error',
      () => {
        video.remove();
        reject(new Error(`cannot load media file ${src}`));
      },
      { once: true },
    );
  });

  const destination = audioContext.createMediaStreamDestination();
  audioContext.createMediaElementSource(video).connect(destination);
  return {
    video,
    videoTrack: video.captureStream().getVideoTracks()[0],
    audioTrack: destination.stream.getAudioTracks()[0],
  };
};
