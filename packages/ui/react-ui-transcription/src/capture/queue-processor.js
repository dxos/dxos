//
// Copyright 2026 DXOS.org
//

/* eslint-disable no-undef */

/** Longest backlog held; the oldest audio is dropped past it. */
const MAX_BACKLOG_SECONDS = 15;

/** How much faster than speech a backlog plays. */
const CATCH_UP_SPEED = 1.5;

/** A backlog shorter than this plays at normal speed. */
const CAUGHT_UP_SECONDS = 0.15;

/** Catching up joins slices of this length, each starting where it best continues the last, which keeps the pitch. */
const SLICE_SECONDS = 0.03;
const FADE_SECONDS = 0.008;
const SEARCH_SECONDS = 0.012;

/** Audio this much quieter than the recent loudest counts as a pause, whatever the room's noise level. */
const PAUSE_RATIO = 0.1;

/**
 * Passes audio through, holding it back until released. A released backlog plays in order, faster than it was spoken
 * but at the same pitch, so nothing said is lost and the delay goes away.
 */
class QueueProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.backlog = new Float32Array(Math.ceil(MAX_BACKLOG_SECONDS * sampleRate));
    this.length = 0;
    /** Samples ready to play, taken from the backlog. */
    this.ready = new Float32Array(0);
    /** What would have followed the last slice; the next slice fades in over it. */
    this.tail = undefined;
    this.listening = false;
    this.released = false;
    this.draining = false;
    this.spoken = false;
    this.loudest = 0;
    this.port.onmessage = ({ data }) => {
      switch (data.type) {
        case 'listen':
          this.listening = data.value;
          break;
        case 'release':
          this.released = data.value;
          break;
        case 'drain':
          this.draining = true;
          this.spoken = this.hasSpeech();
          break;
        case 'clear':
          this.length = 0;
          this.ready = new Float32Array(0);
          this.tail = undefined;
          this.spoken = false;
          break;
      }
    };
  }

  /** Whether anything waiting is louder than a pause. */
  hasSpeech() {
    return this.backlog.subarray(0, this.length).some((sample) => Math.abs(sample) > this.loudest * PAUSE_RATIO);
  }

  append(samples) {
    const excess = this.length + samples.length - this.backlog.length;
    if (excess > 0) {
      this.drop(excess);
    }
    this.backlog.set(samples, this.length);
    this.length += samples.length;
  }

  drop(count) {
    this.backlog.copyWithin(0, count, this.length);
    this.length -= count;
  }

  /** Where, within the search range, the backlog best continues the tail. */
  findJoin(tail, range) {
    let best = 0;
    let bestScore = -Infinity;
    // Every other offset and sample, which is close enough to align the voice's pitch.
    for (let offset = 0; offset < range; offset += 2) {
      let product = 0;
      let energy = 1e-9;
      for (let index = 0; index < tail.length; index += 2) {
        const sample = this.backlog[offset + index];
        product += sample * tail[index];
        energy += sample * sample;
      }
      const score = product / Math.sqrt(energy);
      if (score > bestScore) {
        bestScore = score;
        best = offset;
      }
    }
    return best;
  }

  /** Moves the next samples from the backlog to `ready`. */
  advance(quantum) {
    const slice = Math.round(SLICE_SECONDS * sampleRate);
    const fade = Math.round(FADE_SECONDS * sampleRate);
    const range = Math.round(SEARCH_SECONDS * sampleRate);
    const skip = Math.round(slice * (CATCH_UP_SPEED - 1));
    const hurry = this.length > CAUGHT_UP_SECONDS * sampleRate + range + slice + fade + skip;
    const tail = this.tail;
    if (!hurry && !tail) {
      // What little is left goes in a pause, where nobody hears it.
      if (this.length > quantum && !this.hasSpeech()) {
        this.drop(this.length - quantum);
      }
      const count = Math.min(quantum, this.length);
      this.ready = this.backlog.slice(0, count);
      this.drop(count);
      return;
    }

    const start = tail && this.length >= range + fade ? this.findJoin(tail, range) : 0;
    const count = Math.min(slice, this.length - start);
    this.ready = this.backlog.slice(start, start + count);
    if (tail) {
      for (let index = 0; index < Math.min(fade, count); index++) {
        const weight = index / fade;
        this.ready[index] = this.ready[index] * weight + tail[index] * (1 - weight);
      }
    }
    if (hurry) {
      this.tail = this.backlog.slice(start + count, start + count + fade);
      // Half the search range, since a join lands on average that far in.
      this.drop(start + count + skip - range / 2);
    } else {
      this.tail = undefined;
      this.drop(start + count);
    }
  }

  process([input], [output]) {
    const channel = input?.[0];
    if (this.listening && channel) {
      this.loudest = channel.reduce((max, sample) => Math.max(max, Math.abs(sample)), this.loudest * 0.9998);
      this.append(channel);
    }

    if (this.released) {
      const target = output[0];
      let filled = 0;
      while (filled < target.length) {
        if (this.ready.length === 0) {
          this.advance(target.length - filled);
          if (this.ready.length === 0) {
            break;
          }
        }
        const count = Math.min(target.length - filled, this.ready.length);
        target.set(this.ready.subarray(0, count), filled);
        this.ready = this.ready.subarray(count);
        filled += count;
      }
    }

    if (this.draining && this.length === 0 && this.ready.length === 0) {
      this.draining = false;
      this.port.postMessage({ spoken: this.spoken });
    }
    return true;
  }
}

registerProcessor('dxos-queue-processor', QueueProcessor);
