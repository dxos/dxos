//
// Copyright 2026 DXOS.org
//

import { sleep } from '@dxos/async';

import { type CreateTranscriber, type Transcriber, type TranscriberCallbacks } from '../asr/index.ts';
import { type ScriptedUtterance } from './scripted-source.ts';

export type ScriptedTranscriberOptions = {
  /** Segments delivered in order, one per {@link ScriptedTranscriberOptions.intervalMs}, while started. */
  readonly segments: readonly ScriptedUtterance[];
  /** Pause before each segment, standing in for the time it took to say. Default: 1000. */
  readonly intervalMs?: number;
};

/**
 * A {@link Transcriber} that speaks a fixed script instead of listening: no microphone, network or service, so a
 * pipeline, a story or a test can run transcription offline and deterministically.
 */
export const createScriptedTranscriber =
  ({ segments, intervalMs = 1_000 }: ScriptedTranscriberOptions): CreateTranscriber =>
  (callbacks) =>
    new ScriptedTranscriber(segments, intervalMs, callbacks);

class ScriptedTranscriber implements Transcriber {
  #startedAt?: number;
  #next = 0;
  #running = false;
  #playing: Promise<void> = Promise.resolve();

  constructor(
    private readonly _segments: readonly ScriptedUtterance[],
    private readonly _intervalMs: number,
    private readonly _callbacks: TranscriberCallbacks,
  ) {}

  get startedAt(): number | undefined {
    return this.#startedAt;
  }

  async open(): Promise<void> {}

  async close(): Promise<void> {
    this.#running = false;
  }

  start(): void {
    if (this.#running) {
      return;
    }
    this.#running = true;
    const [first] = this._segments;
    this.#startedAt ??= first?.started ? Date.parse(first.started) : Date.now();
    this.#playing = this.#play();
  }

  stop(): void {
    this.#running = false;
  }

  async flush(): Promise<void> {
    this.#running = false;
    await this.#playing;
  }

  abort(): void {
    this.#running = false;
  }

  async #play(): Promise<void> {
    while (this.#running && this.#next < this._segments.length) {
      await sleep(this._intervalMs);
      if (!this.#running) {
        return;
      }
      const index = this.#next++;
      const { started, text } = this._segments[index];
      const at = started ? Date.parse(started) : Date.now();
      await this._callbacks.onUtterance({
        _tag: 'utterance',
        id: `scripted-${index}`,
        final: true,
        text,
        start: at - (this.#startedAt ?? at),
      });
    }
  }
}
