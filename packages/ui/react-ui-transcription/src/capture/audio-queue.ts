//
// Copyright 2026 DXOS.org
//

import { Trigger } from '@dxos/async';
import { log } from '@dxos/log';

/**
 * A copy of a track that can hold its audio back while there is nowhere to send it, so speech is delayed rather than
 * lost while a call connects. Silent until {@link listen}.
 */
export class AudioQueue {
  static async open(track: MediaStreamTrack): Promise<AudioQueue> {
    const context = new AudioContext();
    try {
      await context.audioWorklet.addModule(new URL('./queue-processor.js', import.meta.url));
      const node = new AudioWorkletNode(context, 'dxos-queue-processor', {
        channelCount: 1,
        channelCountMode: 'explicit',
        outputChannelCount: [1],
      });
      const destination = context.createMediaStreamDestination();
      context
        .createMediaStreamSource(new MediaStream([track]))
        .connect(node)
        .connect(destination);
      // Created outside a user gesture it may start suspended, and would then publish silence.
      if (context.state === 'suspended') {
        log.info('audio queue started suspended; resuming');
        context.resume().catch((err) => log.catch(err));
      }
      return new AudioQueue(context, node, destination.stream.getAudioTracks()[0]);
    } catch (err) {
      await context.close();
      throw err;
    }
  }

  readonly #drained = new Trigger<boolean>();

  private constructor(
    private readonly _context: AudioContext,
    private readonly _node: AudioWorkletNode,
    /** The queue's output; live for as long as the queue is open. */
    readonly track: MediaStreamTrack,
  ) {
    _node.port.onmessage = ({ data }) => this.#drained.wake(data.spoken === true);
  }

  /** Whether the source is heard; audio already queued still plays when it is not. */
  listen(value: boolean): void {
    this._node.port.postMessage({ type: 'listen', value });
  }

  /** Whether queued audio plays; otherwise it accumulates. */
  release(value: boolean): void {
    this._node.port.postMessage({ type: 'release', value });
  }

  /** Resolves once the queued audio has played, with whether it held speech; rejects on the timeout. */
  async drain(timeout: number): Promise<boolean> {
    this.#drained.reset();
    this._node.port.postMessage({ type: 'drain' });
    return this.#drained.wait({ timeout });
  }

  /** Drops the queued audio, which ends a {@link drain}. */
  clear(): void {
    this._node.port.postMessage({ type: 'clear' });
  }

  async close(): Promise<void> {
    this.track.stop();
    await this._context.close();
  }
}
