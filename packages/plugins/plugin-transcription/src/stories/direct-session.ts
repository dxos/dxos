//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { Trigger } from '@dxos/async';
import { log } from '@dxos/log';
import { type PcmCapture, startPcmCapture } from '@dxos/react-ui-transcription/capture';

/** Served by the Storybook dev server (`transcribe-proxy.ts`), which holds the Cloudflare token. */
const PROXY_ROUTE = '/api/transcribe';

const SAMPLE_RATE = 16_000;

/** Samples per frame sent: 80 ms, the size Deepgram recommends for Flux. */
const FRAME_SAMPLES = 1_280;

/** Longest wait after a stop for the model's last words. */
const DRAIN_MS = 2_000;

export const SPEECH_MODELS = ['flux', 'nova-3'] as const;

export type SpeechModel = (typeof SPEECH_MODELS)[number];

/** Medians in milliseconds, unset until measured. */
export type SessionStats = {
  /** From the session's start until the model takes audio; words spoken meanwhile are queued, not lost. */
  connect?: number;
  /** From the end of a word being spoken to its first appearance. */
  word?: number;
  /** From the end of an utterance's last word to its final text. */
  final?: number;
};

export type SessionCallbacks = {
  /** The current utterance's text so far, exactly as the model sent it; after `final`, the next call starts another. */
  onText: (text: string, final: boolean) => void;
  onStats: (stats: SessionStats) => void;
  onError: (message: string) => void;
};

const Words = Schema.Array(Schema.Struct({ end: Schema.Number }));

const ProxyReply = Schema.Struct({ url: Schema.optional(Schema.String), error: Schema.optional(Schema.String) });

const ServerMessage = Schema.Union([
  Schema.Struct({ type: Schema.Literal('Ready') }),
  // Nova-3.
  Schema.Struct({
    type: Schema.Literal('Results'),
    is_final: Schema.Boolean,
    channel: Schema.Struct({ alternatives: Schema.Array(Schema.Struct({ transcript: Schema.String, words: Words })) }),
  }),
  // Flux.
  Schema.Struct({
    type: Schema.Literal('TurnInfo'),
    event: Schema.String,
    transcript: Schema.String,
    words: Words,
  }),
]);

const decodeMessage = Schema.decodeUnknownOption(Schema.fromJsonString(ServerMessage));

const median = (values: readonly number[]): number | undefined =>
  values.length === 0 ? undefined : values.toSorted((left, right) => left - right)[Math.floor(values.length / 2)];

/** Streams one track to a speech model over a WebSocket, with no processing of the text that comes back. */
export class DirectSession {
  readonly #model: SpeechModel;
  readonly #callbacks: SessionCallbacks;
  readonly #startedAt = performance.now();
  readonly #drained = new Trigger();
  readonly #wordLags: number[] = [];
  readonly #finalLags: number[] = [];

  #capture?: PcmCapture;
  #socket?: WebSocket;
  #ready = false;
  #stopping = false;
  /** Frames captured before the model was ready. */
  #queue: Int16Array<ArrayBuffer>[] = [];
  #frame = new Int16Array(FRAME_SAMPLES);
  #filled = 0;
  /** When the audio's first sample was captured; word times count from it. */
  #audioStartedAt?: number;
  #connect?: number;
  /** The utterance not yet final, and how many of its words have been seen. */
  #pending = '';
  #seenWords = 0;

  constructor(model: SpeechModel, callbacks: SessionCallbacks) {
    this.#model = model;
    this.#callbacks = callbacks;
  }

  async start(track: MediaStreamTrack): Promise<void> {
    // Capture starts first, so the words spoken while connecting are transcribed too.
    const capture = await startPcmCapture(track, (samples) => this.#push(samples));
    if (this.#stopping) {
      await capture.stop();
      return;
    }
    this.#capture = capture;

    const response = await fetch(PROXY_ROUTE);
    const reply = Schema.decodeUnknownSync(ProxyReply)(await response.json());
    if (!reply.url) {
      throw new Error(reply.error ?? `Transcription proxy failed (${response.status}).`);
    }
    if (this.#stopping) {
      return;
    }
    const socket = new WebSocket(`${reply.url}?model=${this.#model}`);
    this.#socket = socket;
    socket.onmessage = ({ data }) => this.#receive(data);
    socket.onclose = ({ code, reason }) => {
      this.#drained.wake();
      if (!this.#stopping) {
        this.#callbacks.onError(`The model closed the stream (${reason || code}).`);
      }
    };
  }

  /** Stops the audio, waits for the model's last words, and closes the stream. */
  async stop(): Promise<void> {
    if (this.#stopping) {
      return;
    }
    this.#stopping = true;
    await this.#capture?.stop();
    const socket = this.#socket;
    if (socket && this.#ready && socket.readyState === WebSocket.OPEN) {
      socket.send(this.#frame.slice(0, this.#filled));
      if (this.#model === 'flux') {
        // Flux drops an unfinished turn when closed, and ends a turn only on hearing silence.
        socket.send(new Int16Array(SAMPLE_RATE * 2));
      } else {
        socket.send(JSON.stringify({ type: 'CloseStream' }));
      }
      await this.#drained.wait({ timeout: DRAIN_MS }).catch(() => log.info('model sent no final text after stop'));
    }
    socket?.close();
    if (this.#pending) {
      this.#emit(this.#pending, true);
    }
  }

  #push(samples: Float32Array): void {
    this.#audioStartedAt ??= performance.now() - (samples.length / SAMPLE_RATE) * 1_000;
    for (const sample of samples) {
      this.#frame[this.#filled++] = Math.max(-1, Math.min(1, sample)) * 0x7fff;
      if (this.#filled === FRAME_SAMPLES) {
        const frame = this.#frame;
        this.#frame = new Int16Array(FRAME_SAMPLES);
        this.#filled = 0;
        if (this.#ready) {
          this.#socket?.send(frame);
        } else {
          this.#queue.push(frame);
        }
      }
    }
  }

  #receive(data: unknown): void {
    const message = Option.getOrUndefined(decodeMessage(data));
    switch (message?.type) {
      case 'Ready': {
        this.#ready = true;
        this.#connect = performance.now() - this.#startedAt;
        this.#queue.forEach((frame) => this.#socket?.send(frame));
        this.#queue = [];
        this.#reportStats();
        break;
      }
      case 'Results': {
        const [best] = message.channel.alternatives;
        if (best) {
          this.#update(best.transcript, best.words, message.is_final);
        }
        break;
      }
      case 'TurnInfo': {
        const final = message.event === 'EndOfTurn';
        this.#update(message.transcript, message.words, final);
        if (final && this.#stopping) {
          this.#drained.wake();
        }
        break;
      }
    }
  }

  #update(text: string, words: typeof Words.Type, final: boolean): void {
    // Audio sent after a stop arrives faster than real time, so its lag means nothing.
    if (!this.#stopping && this.#audioStartedAt !== undefined) {
      const heardAt = performance.now() - this.#audioStartedAt;
      this.#wordLags.push(...words.slice(this.#seenWords).map(({ end }) => heardAt - end * 1_000));
      const last = words.at(-1);
      if (final && last) {
        this.#finalLags.push(heardAt - last.end * 1_000);
      }
      this.#reportStats();
    }
    this.#seenWords = final ? 0 : Math.max(this.#seenWords, words.length);
    if (text || this.#pending) {
      this.#emit(text || this.#pending, final);
    }
  }

  #emit(text: string, final: boolean): void {
    this.#pending = final ? '' : text;
    this.#callbacks.onText(text, final);
  }

  #reportStats(): void {
    this.#callbacks.onStats({
      connect: this.#connect,
      word: median(this.#wordLags),
      final: median(this.#finalLags),
    });
  }
}
