//
// Copyright 2026 DXOS.org
//

import { type ConnectRealtimeKit, RealtimeKitSessionImpl, connectRealtimeKit } from '@dxos/av';
import { type Client } from '@dxos/client';
import { CallsServiceClient } from '@dxos/client/calls';
import { Context } from '@dxos/context';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import { toPublicKey } from '@dxos/protocols/buf';

import { holdLastFrame, loadMediaFile } from './call-simulation.ts';
import { SESSION_STORE, presenceKey } from './media-service.ts';

export type CallGuestOptions = {
  /** The guest's own client: its identity is who RealtimeKit hears, and it must be a member of the room's space. */
  client: Client;
  /** The ECHO URI of the object the call is for. */
  roomId: string;
  /** Media file (WebM in Chromium) whose picture and sound the guest publishes as its camera and microphone. */
  src: string;
  /** The name on the guest's tile; its identity's display name when absent. */
  name?: string;
  connect?: ConnectRealtimeKit;
};

/**
 * A real participant of a room's call that is not this device's user: it joins through calls-service as its own
 * identity, with a RealtimeKit session of its own beside the device's, and publishes a media file as its camera and
 * microphone. Everyone in the call, RealtimeKit's transcription included, hears and sees it as any other participant.
 * For stories and end-to-end tests that need a call with several speakers in one page.
 */
export class CallGuest {
  readonly #session: RealtimeKitSessionImpl;
  readonly #video: HTMLVideoElement;
  readonly #audioContext: AudioContext;
  readonly #tracks: MediaStreamTrack[];

  private constructor(
    session: RealtimeKitSessionImpl,
    video: HTMLVideoElement,
    audioContext: AudioContext,
    tracks: MediaStreamTrack[],
  ) {
    this.#session = session;
    this.#video = video;
    this.#audioContext = audioContext;
    this.#tracks = tracks;
  }

  /** Joins the room's meeting and publishes the file, paused on its first frame until {@link start}. */
  static async join({ client, roomId, src, name, connect = connectRealtimeKit }: CallGuestOptions): Promise<CallGuest> {
    const identity = client.halo.identity.get();
    const deviceKey = toPublicKey(client.halo.device?.deviceKey)?.toHex();
    invariant(identity && deviceKey, 'a call guest needs an identity and a device');

    const audioContext = new AudioContext();
    const { video, videoTrack, audioTrack } = await loadMediaFile(audioContext, src).catch(async (err) => {
      await audioContext.close();
      throw err;
    });
    holdLastFrame(video);
    const tracks = [audioTrack, ...(videoTrack ? [videoTrack] : [])];
    const session = new RealtimeKitSessionImpl(connect);
    const guest = new CallGuest(session, video, audioContext, tracks);
    try {
      const calls = new CallsServiceClient(client.edge.http);
      const { authToken } = await calls.joinCallRoom(Context.default(), { roomId, deviceKey });
      const meeting = await session.join(authToken);
      await meeting.self.enableAudio(audioTrack);
      if (videoTrack) {
        await meeting.self.enableVideo(videoTrack);
      }
      // Tiles take their name from the session store, as `MediaService` shares this device's.
      const displayName = name ?? identity.profile?.displayName;
      if (displayName) {
        await meeting
          .openStore(SESSION_STORE)
          .then((store) => store.set(presenceKey(deviceKey), { name: displayName }))
          .catch((err) => log.warn('guest presence not shared', { err }));
      }
      return guest;
    } catch (err) {
      await guest.leave();
      throw err;
    }
  }

  /** Plays the file from the top, so several guests of one scripted conversation start on one cue. */
  async start(): Promise<void> {
    await this.#audioContext.resume();
    this.#video.currentTime = 0;
    await this.#video.play();
  }

  /** Stops the file where it is: the guest stays in the meeting, silent and on that frame. */
  pause(): void {
    this.#video.pause();
  }

  /** Leaves the meeting and releases the file. */
  async leave(): Promise<void> {
    await this.#session.leave();
    this.#tracks.forEach((track) => track.stop());
    this.#video.pause();
    this.#video.remove();
    await this.#audioContext.close();
  }
}
