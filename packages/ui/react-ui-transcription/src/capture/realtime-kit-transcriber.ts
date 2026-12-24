//
// Copyright 2026 DXOS.org
//

import { Trigger, sleep } from '@dxos/async';
import { type RealtimeKitMeeting, type RealtimeKitTranscript, connectRealtimeKit, preloadRealtimeKit } from '@dxos/av';
import { Resource } from '@dxos/context';
import { log } from '@dxos/log';
import { type CreateTranscriber, type Transcriber, type TranscriberCallbacks } from '@dxos/pipeline-transcription';
import { type ContentBlock } from '@dxos/types';

import { AudioQueue } from './audio-queue.ts';

/**
 * Mints a participant token for this identity's one-person transcription meeting
 * (`CallsServiceClient.joinTranscription`). It may answer with an earlier token unless asked to `refresh`.
 */
export type JoinTranscription = (options?: { refresh?: boolean }) => Promise<{ authToken: string }>;

export type RealtimeKitTranscriberOptions = {
  /** The audio to transcribe: a microphone, a file playing, or system audio. */
  audioStreamTrack: MediaStreamTrack;
  join: JoinTranscription;
  /** Called with true once the call takes audio, and with false when it is left or lost. */
  onConnectedChange?: (connected: boolean) => void;
};

/**
 * Upper bound on how long {@link Transcriber.flush} waits for the final segment of speech already sent: a final
 * normally follows the last partial within a second, and an utterance that never finalises must not hang a drain.
 */
const FLUSH_TIMEOUT_MS = 3_000;

/** The service hears nothing for about the first second of a newly published track, so speech is held back for it. */
const PUBLISH_SETTLE_MS = 1_500;

/** Upper bound on how long {@link Transcriber.flush} waits for speech queued while connecting to be sent. */
const DRAIN_TIMEOUT_MS = 10_000;

/** `roomLeft` states in which RealtimeKit lost the connection, so a fresh join resumes; the rest end the meeting. */
const RECONNECT_STATES = new Set(['disconnected', 'failed']);

/**
 * Does the part of a connection that needs no audio: loads the SDK and has `join` mint its token. A `join` that keeps
 * its token then starts the next session sooner.
 */
export const prepareRealtimeKit = async (join: JoinTranscription): Promise<void> => {
  await Promise.all([preloadRealtimeKit(), join()]);
};

/** Builds the RealtimeKit transcriber for a track; what consumers pass wherever a {@link CreateTranscriber} is taken. */
export const createRealtimeKitTranscriber =
  (options: RealtimeKitTranscriberOptions): CreateTranscriber =>
  (callbacks) =>
    new RealtimeKitTranscriber(options, callbacks);

/**
 * Live transcription through Cloudflare RealtimeKit: the track is published to a meeting where this device is the
 * only participant, and the meeting's own transcription (the same one calls use) streams back the device's words.
 *
 * Audio is heard only between {@link start} and {@link stop}, which is what a speaking gate or push-to-talk toggles.
 * What is heard before the meeting is joined, or while it is rejoined, is queued and sent once it can be.
 */
export class RealtimeKitTranscriber extends Resource implements Transcriber {
  #meeting?: RealtimeKitMeeting;
  #unsubscribe: (() => void)[] = [];
  /**
   * What is published, once per meeting: `stop` silences it rather than unpublishing, since a speaking gate toggles at
   * every pause and a republish each time would clip the start of the next utterance.
   */
  #queue?: AudioQueue;
  #listening = false;
  /** Media changes run in call order: an `enableAudio` still connecting must not land after a later `disableAudio`. */
  #media: Promise<void> = Promise.resolve();
  /** Segment deliveries run in arrival order, each waiting for the previous `onSegments` to settle. */
  #delivery: Promise<void> = Promise.resolve();
  /** Set while RealtimeKit has reported a partial transcript that has not yet been finalised. */
  #pending = false;
  #settled = new Trigger();

  constructor(
    private readonly _options: RealtimeKitTranscriberOptions,
    private readonly _callbacks: TranscriberCallbacks,
  ) {
    super();
    this.#settled.wake();
  }

  protected override async _open(): Promise<void> {
    this.#queue = await AudioQueue.open(this._options.audioStreamTrack);
    this.#queue.listen(this.#listening);
    try {
      await this.#connect();
    } catch (err) {
      // The token may be an earlier one that no longer works.
      log.info('transcription join failed; retrying with a new token', { err });
      try {
        await this.#connect({ refresh: true });
      } catch (retryErr) {
        await this.#closeQueue();
        throw retryErr;
      }
    }
  }

  protected override async _close(): Promise<void> {
    const meeting = this.#meeting;
    this.#detach();
    if (meeting) {
      await this.#media;
      await meeting.leave();
    }
    await this.#closeQueue();
  }

  start(): void {
    this.#listening = true;
    this.#queue?.listen(true);
  }

  stop(): void {
    this.#listening = false;
    this.#queue?.listen(false);
  }

  async flush(): Promise<void> {
    this.stop();
    await this.#media;
    try {
      if ((await this.#queue?.drain(DRAIN_TIMEOUT_MS)) && !this.#pending) {
        // Speech just sent has a final segment coming, though no partial has announced it yet.
        this.#settled.reset();
      }
    } catch (err) {
      log.info('transcription flush timed out sending queued audio', { err });
    }
    await this.#settled.wait({ timeout: FLUSH_TIMEOUT_MS }).catch(() => {
      log.info('transcription flush timed out waiting for a final segment');
    });
    await this.#delivery;
  }

  abort(): void {
    this.#queue?.clear();
    this.#release();
  }

  async #closeQueue(): Promise<void> {
    const queue = this.#queue;
    this.#queue = undefined;
    await queue?.close();
  }

  #enqueueMedia(change: () => Promise<void> | void): void {
    this.#media = this.#media.then(change).catch((err) => log.catch(err));
  }

  #release(): void {
    this.#pending = false;
    this.#settled.wake();
  }

  /** Joins a meeting, publishes the queue, and lets it play what was heard meanwhile. */
  async #connect(options?: { refresh: boolean }): Promise<void> {
    const { authToken } = await this._options.join(options);
    const meeting = await connectRealtimeKit(authToken);
    this.#meeting = meeting;
    this.#unsubscribe = [meeting.onTranscript(this.#onTranscript), meeting.onRoomLeft(this.#onRoomLeft)];
    const queue = this.#queue;
    if (queue) {
      this.#enqueueMedia(async () => {
        await meeting.self.enableAudio(queue.track);
        // Not awaited, since a close waits for media changes.
        void sleep(PUBLISH_SETTLE_MS).then(() => {
          if (this.#meeting === meeting) {
            queue.release(true);
            this._options.onConnectedChange?.(true);
          }
        });
      });
    }
  }

  #detach(): void {
    this.#meeting = undefined;
    this.#queue?.release(false);
    this._options.onConnectedChange?.(false);
    this.#release();
    this.#unsubscribe.forEach((unsubscribe) => unsubscribe());
    this.#unsubscribe = [];
  }

  readonly #onTranscript = (data: RealtimeKitTranscript): void => {
    // An identity can run several transcriptions at once (microphone and system audio, or two devices), each a peer
    // of the same participant in its one meeting, so a peer keeps only its own words.
    if (!this.#meeting || data.peerId !== this.#meeting.self.id) {
      return;
    }
    if (data.isPartialTranscript) {
      if (!this.#pending) {
        this.#pending = true;
        this.#settled.reset();
      }
      this._callbacks.onPartial?.(data.transcript.trim());
      return;
    }

    this.#release();
    const text = data.transcript.trim();
    if (text.length === 0) {
      return;
    }
    const segment: ContentBlock.Transcript = {
      _tag: 'transcript',
      started: data.date.toISOString(),
      text,
    };
    this.#delivery = this.#delivery.then(() => this._callbacks.onSegments([segment])).catch((err) => log.catch(err));
  };

  readonly #onRoomLeft = (state: string): void => {
    this.#detach();
    if (!RECONNECT_STATES.has(state)) {
      // Ended, kicked or rejected: a rejoin would be refused the same way, so the session takes no more audio.
      log.warn('transcription meeting ended', { state });
      this._callbacks.onEnded?.(state);
      return;
    }
    log.info('transcription meeting lost; rejoining', { state });
    void this.#connect({ refresh: true })
      .then(async () => {
        // A close that ran while the rejoin was in flight left this meeting to us.
        if (!this.isOpen) {
          const meeting = this.#meeting;
          this.#detach();
          await meeting?.leave();
        }
      })
      .catch((err) => log.catch(err));
  };
}
