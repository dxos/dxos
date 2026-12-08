//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import { log } from '@dxos/log';
import { type Transcriber, type TranscriberCallbacks } from '@dxos/pipeline-transcription';
import { type ContentBlock } from '@dxos/types';

export type TranscriptRecorderDeps<Target, Track extends { stop(): void }> = {
  /** Opens the microphone. */
  acquireTrack: () => Promise<Track>;
  /** Builds the live transcriber for a track; throws when transcription is not configured. */
  createTranscriber: (track: Track, callbacks: TranscriberCallbacks) => Transcriber;
  /** Appends a batch of final segments to the target. */
  write: (target: Target, blocks: ContentBlock.Transcript[]) => Promise<void>;
};

type Session<Track> = {
  stopped: boolean;
  track?: Track;
  transcriber?: Transcriber;
};

/**
 * App-wide owner of live recordings, one per transcript key. A view only reads and toggles the state, so remounting
 * or switching views never orphans a session that the UI can no longer stop.
 */
export class TranscriptRecorder<Target, Track extends { stop(): void } = MediaStreamTrack> {
  readonly #active = Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(Atom.keepAlive);
  readonly #recordingFamily = Atom.family((key: string) => Atom.make((get) => get(this.#active).has(key)));
  readonly #sessions = new Map<string, Session<Track>>();

  constructor(
    private readonly _registry: Registry.AtomRegistry,
    private readonly _deps: TranscriptRecorderDeps<Target, Track>,
  ) {}

  /** Whether the transcript under `key` is being recorded. */
  recordingAtom(key: string): Atom.Atom<boolean> {
    return this.#recordingFamily(key);
  }

  async toggle(key: string, target: Target): Promise<void> {
    if (this.#sessions.has(key)) {
      await this.stop(key);
    } else {
      await this.start(key, target);
    }
  }

  async start(key: string, target: Target): Promise<void> {
    if (this.#sessions.has(key)) {
      return;
    }
    const session: Session<Track> = { stopped: false };
    this.#sessions.set(key, session);
    this.#setActive(key, true);
    try {
      const track = await this._deps.acquireTrack();
      if (session.stopped) {
        track.stop();
        return;
      }
      session.track = track;
      const transcriber = this._deps.createTranscriber(track, {
        onSegments: (blocks) => this._deps.write(target, blocks),
        onEnded: () => void this.stop(key).catch((err) => log.catch(err)),
      });
      session.transcriber = transcriber;
      await transcriber.open();
      // `close()` returns at once on a resource still opening, so a stop that raced the connect is honoured here.
      if (session.stopped) {
        await transcriber.close();
        return;
      }
      transcriber.start();
    } catch (err) {
      log.catch(err);
      await this.stop(key);
    }
  }

  async stop(key: string): Promise<void> {
    const session = this.#sessions.get(key);
    if (!session) {
      return;
    }
    session.stopped = true;
    this.#sessions.delete(key);
    this.#setActive(key, false);
    session.track?.stop();
    session.transcriber?.stop();
    await session.transcriber?.close();
  }

  /** Stops every recording. */
  async close(): Promise<void> {
    await Promise.all([...this.#sessions.keys()].map((key) => this.stop(key)));
  }

  #setActive(key: string, active: boolean): void {
    const next = new Set(this._registry.get(this.#active));
    if (active) {
      next.add(key);
    } else {
      next.delete(key);
    }
    this._registry.set(this.#active, next);
  }
}
