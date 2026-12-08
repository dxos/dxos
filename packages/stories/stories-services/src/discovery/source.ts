//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';

import { type DemoEvent } from './types.ts';

export type Listener<T> = (value: T) => void;

/**
 * Where a session's events come from: a recording here, the running agent later. A subscriber first receives the
 * session so far, starting with its `session-started` event, then each event as it happens.
 */
export interface EventSource {
  subscribe(listener: Listener<DemoEvent>): () => void;
}

export type ReplayStatus = {
  /** How many events have been emitted. */
  cursor: number;
  total: number;
  playing: boolean;
  speed: number;
};

export type ReplayOptions = {
  /** Emit this many events before playback starts; `total` shows the end state. */
  cursor?: number;
  speed?: number;
  /** The longest pause between two events, in recorded milliseconds, so idle stretches do not stall a demo. */
  maxGap?: number;
};

const DEFAULT_MAX_GAP = 1_400;

/** Plays a recorded session back with its own pacing; play, pause, step, restart and speed are its controls. */
export class ReplaySource implements EventSource {
  readonly #events: readonly DemoEvent[];
  readonly #maxGap: number;
  readonly #listeners = new Set<Listener<DemoEvent>>();
  readonly #statusListeners = new Set<Listener<ReplayStatus>>();
  #cursor: number;
  #speed: number;
  #fiber: Fiber.Fiber<void> | undefined;

  constructor(events: readonly DemoEvent[], { cursor = 0, speed = 1, maxGap = DEFAULT_MAX_GAP }: ReplayOptions = {}) {
    this.#events = events;
    this.#cursor = Math.min(Math.max(cursor, 0), events.length);
    this.#speed = speed;
    this.#maxGap = maxGap;
  }

  get status(): ReplayStatus {
    return { cursor: this.#cursor, total: this.#events.length, playing: this.#fiber !== undefined, speed: this.#speed };
  }

  subscribe(listener: Listener<DemoEvent>): () => void {
    this.#listeners.add(listener);
    this.#events.slice(0, this.#cursor).forEach(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Notified whenever the cursor, speed or play state changes. */
  onStatus(listener: Listener<ReplayStatus>): () => void {
    this.#statusListeners.add(listener);
    return () => {
      this.#statusListeners.delete(listener);
    };
  }

  play(): void {
    if (this.#fiber !== undefined) {
      return;
    }
    if (this.#cursor >= this.#events.length) {
      this.#rewind();
    }
    this.#fiber = Effect.runFork(this.#run());
    this.#notify();
  }

  pause(): void {
    this.#stop();
    this.#notify();
  }

  /** Emits the next event now, pausing playback. */
  step(): void {
    this.#stop();
    this.#emitNext();
    this.#notify();
  }

  /** Starts the session over and plays it. */
  restart(): void {
    this.#stop();
    this.#rewind();
    this.play();
  }

  setSpeed(speed: number): void {
    this.#speed = speed;
    if (this.#fiber !== undefined) {
      // The pending sleep was timed at the old speed.
      this.#stop();
      this.play();
    } else {
      this.#notify();
    }
  }

  /** Stops playback for good. */
  dispose(): void {
    this.#stop();
    this.#listeners.clear();
    this.#statusListeners.clear();
  }

  #run(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      while (this.#cursor < this.#events.length) {
        yield* Effect.sleep(this.#gap() / this.#speed);
        this.#emitNext();
        this.#notify();
      }
      this.#fiber = undefined;
      this.#notify();
    });
  }

  /** The recorded pause before the next event, capped by `maxGap`. */
  #gap(): number {
    const next = this.#events[this.#cursor];
    const previous = this.#events[this.#cursor - 1];
    return next && previous ? Math.min(Math.max(next.at - previous.at, 0), this.#maxGap) : 0;
  }

  #emitNext(): void {
    const event = this.#events[this.#cursor];
    if (event) {
      this.#cursor++;
      this.#listeners.forEach((listener) => listener(event));
    }
  }

  #rewind(): void {
    this.#cursor = 0;
    this.#emitNext();
  }

  #stop(): void {
    if (this.#fiber !== undefined) {
      const fiber = this.#fiber;
      this.#fiber = undefined;
      Effect.runFork(Fiber.interrupt(fiber));
    }
  }

  #notify(): void {
    const status = this.status;
    this.#statusListeners.forEach((listener) => listener(status));
  }
}
