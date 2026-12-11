//
// Copyright 2026 DXOS.org
//

import { type ConnectRealtimeKit, RealtimeKitSessionImpl, connectRealtimeKit } from '@dxos/av';
import { log } from '@dxos/log';

import { CallsService } from '#types';

import { holdLastFrame, loadMediaFile } from './call-simulation.ts';
import { SESSION_STORE, presenceKey } from './media-service.ts';

/** Marks a guest's participant id, so it is never taken for a device key or the agent's reserved id. */
const GUEST_ID_PREFIX = 'guest-';

/** Characters of the room's URI kept in a guest's id: the tail of its object id, which tells rooms apart. */
const ROOM_TAG_LENGTH = 16;

/**
 * The participant id (`deviceKey` of `CallsService.joinRoom`) of the guest `key` in `roomId`: the same on every join,
 * so a returning guest reuses its roster entry, and different in every room. Only the letters and digits of `key`
 * count, so two guests of one room need keys that differ in those.
 */
export const guestParticipantId = (roomId: string, key: string): string => {
  const slug = (text: string) => text.replace(/[^A-Za-z0-9]/g, '');
  return `${GUEST_ID_PREFIX}${slug(key)}-${slug(roomId).slice(-ROOM_TAG_LENGTH)}`;
};

export type CallGuestOptions = {
  /**
   * A participant token for the guest, from `CallsService.joinRoom` with `participantId` as its `deviceKey` and the
   * guest's name as `guestName`: the caller's own identity vouches for it, so it needs no client of its own.
   */
  authToken: string;
  /** The id the token was minted for (see {@link guestParticipantId}), which peers key the guest's tracks by. */
  participantId: string;
  /** The name on the guest's tile. */
  name: string;
  /** Media file (WebM in Chromium) whose picture and sound the guest publishes as its camera and microphone. */
  src: string;
  connect?: ConnectRealtimeKit;
};

export type CallGuestTracks = Omit<CallGuestOptions, 'src'> & {
  /** Live tracks the guest publishes as its microphone and camera; the caller made them and stops them. */
  audioTrack: MediaStreamTrack;
  videoTrack?: MediaStreamTrack;
};

/** What a guest plays its tracks from, when they are a file's. */
type GuestFile = { video: HTMLVideoElement; audioContext: AudioContext; tracks: MediaStreamTrack[] };

/**
 * A real participant of a room's call that is not this device's user: a RealtimeKit session of its own beside the
 * device's, which publishes a media file as its camera and microphone. Everyone in the call, RealtimeKit's
 * transcription included, hears and sees it as any other participant. For stories and end-to-end tests that need a
 * call with several speakers in one page.
 */
export class CallGuest {
  readonly #session: RealtimeKitSessionImpl;
  /** Absent for a guest of live tracks, which has nothing to play or release. */
  readonly #file?: GuestFile;
  #labelled = false;

  private constructor(session: RealtimeKitSessionImpl, file?: GuestFile) {
    this.#session = session;
    this.#file = file;
  }

  /**
   * Whether calls-service named the guest `<identityDid>/<label>`. One that ignores `guestName` names it by the DID
   * alone, and the guest's speech is then attributed to the identity that added it.
   */
  get labelled(): boolean {
    return this.#labelled;
  }

  /** Joins the token's meeting and publishes the file, paused on its first frame until {@link start}. */
  static async join({
    authToken,
    participantId,
    name,
    src,
    connect = connectRealtimeKit,
  }: CallGuestOptions): Promise<CallGuest> {
    const audioContext = new AudioContext();
    const { video, videoTrack, audioTrack } = await loadMediaFile(audioContext, src).catch(async (err) => {
      await audioContext.close();
      throw err;
    });
    holdLastFrame(video);
    const tracks = [audioTrack, ...(videoTrack ? [videoTrack] : [])];
    const guest = new CallGuest(new RealtimeKitSessionImpl(connect), { video, audioContext, tracks });
    await guest.#enter({ authToken, participantId, name, audioTrack, videoTrack });
    return guest;
  }

  /**
   * Joins the token's meeting and publishes live tracks, such as a stream from another service, which the caller
   * keeps: {@link start} and {@link pause} do nothing for such a guest.
   */
  static async publish({ connect = connectRealtimeKit, ...tracks }: CallGuestTracks): Promise<CallGuest> {
    const guest = new CallGuest(new RealtimeKitSessionImpl(connect));
    await guest.#enter(tracks);
    return guest;
  }

  /** Joins the meeting and publishes the tracks; a guest that cannot is out of the meeting again when this rejects. */
  async #enter({ authToken, participantId, name, audioTrack, videoTrack }: Omit<CallGuestTracks, 'connect'>) {
    try {
      const meeting = await this.#session.join(authToken);
      this.#labelled = CallsService.parseParticipantName(meeting.self.name ?? '').label !== undefined;
      await meeting.self.enableAudio(audioTrack);
      if (videoTrack) {
        await meeting.self.enableVideo(videoTrack);
      }
      // Tiles take their name from the session store, as `MediaService` shares this device's.
      await meeting
        .openStore(SESSION_STORE)
        .then((store) => store.set(presenceKey(participantId), { name }))
        .catch((err) => log.warn('guest presence not shared', { err }));
    } catch (err) {
      await this.leave();
      throw err;
    }
  }

  /** Plays the file from the top, so several guests of one scripted conversation start on one cue. */
  async start(): Promise<void> {
    if (!this.#file) {
      return;
    }
    await this.#file.audioContext.resume();
    this.#file.video.currentTime = 0;
    await this.#file.video.play();
  }

  /** Stops the file where it is: the guest stays in the meeting, silent and on that frame. */
  pause(): void {
    this.#file?.video.pause();
  }

  /** Leaves the meeting and releases the file. */
  async leave(): Promise<void> {
    await this.#session.leave();
    if (this.#file) {
      this.#file.tracks.forEach((track) => track.stop());
      this.#file.video.pause();
      this.#file.video.remove();
      await this.#file.audioContext.close();
    }
  }
}
