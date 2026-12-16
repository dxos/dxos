//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';

import { log } from '@dxos/log';
import { type Transcriber, type TranscriberCallbacks } from '@dxos/pipeline-transcription';
import { type ContentBlock } from '@dxos/types';

export type TranscriptRecorderDeps<Target, Track extends { stop(): void }> = {
  /** Opens the microphone; throws when transcription is not configured. */
  acquireTrack: () => Promise<Track>;
  /** Builds the live transcriber for a track. */
  createTranscriber: (track: Track, callbacks: TranscriberCallbacks) => Transcriber;
  /** Whether the target can still take segments (e.g. not deleted). */
  isAvailable: (target: Target) => boolean;
  /** Appends a batch of final segments to the target. */
  write: (target: Target, blocks: ContentBlock.Transcript[]) => Promise<void>;
};

type Session<Track> = {
  stopped: boolean;
  started: boolean;
  track?: Track;
  transcriber?: Transcriber;
};

/**
 * App-wide owner of live recordings, one per transcript key. A view only reads and toggles the state, so remounting
 * or switching views never orphans a session that the UI can no longer stop.
 */
export class TranscriptRecorder<Target, Track extends { stop(): void } = MediaStreamTrack> {
  readonly #sessions = new Map<string, Session<Track>>();
  readonly #listeners = new Set<() => void>();
  // The session map is the only state: an atom subscribes to it while mounted, so the registry can evict it freely.
  readonly #recordingFamily = Atom.family((key: string) =>
    Atom.make((get) => {
      const update = () => get.setSelf(this.#sessions.has(key));
      this.#listeners.add(update);
      get.addFinalizer(() => this.#listeners.delete(update));
      return this.#sessions.has(key);
    }),
  );

  readonly #deps: TranscriptRecorderDeps<Target, Track>;

  constructor(deps: TranscriptRecorderDeps<Target, Track>) {
    this.#deps = deps;
  }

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

  /** Starts recording; a failed connect releases the microphone and clears the state before rejecting. */
  async start(key: string, target: Target): Promise<void> {
    if (this.#sessions.has(key)) {
      return;
    }
    const session: Session<Track> = { stopped: false, started: false };
    this.#sessions.set(key, session);
    this.#notify();
    await this.#connect(key, target, session).catch(async (err) => {
      // The connect error is the one the caller needs; a cleanup failure on top of it is only logged.
      await this.#end(key, session).catch((cleanupErr) => log.catch(cleanupErr));
      throw err;
    });
  }

  async stop(key: string): Promise<void> {
    const session = this.#sessions.get(key);
    if (session) {
      await this.#end(key, session);
    }
  }

  /** Stops one session; a no-op once it has ended, so a late callback never stops the session that replaced it. */
  async #end(key: string, session: Session<Track>): Promise<void> {
    if (session.stopped) {
      return;
    }
    session.stopped = true;
    this.#sessions.delete(key);
    this.#notify();
    session.track?.stop();
    if (session.started) {
      // Closing detaches the transcript listener, so the final segment of speech already sent must land first.
      await session.transcriber?.flush();
    } else {
      session.transcriber?.stop();
    }
    await session.transcriber?.close();
  }

  /** Stops every recording; one that fails to close does not keep the others running. */
  async close(): Promise<void> {
    const results = await Promise.allSettled([...this.#sessions.keys()].map((key) => this.stop(key)));
    for (const result of results) {
      if (result.status === 'rejected') {
        log.catch(result.reason);
      }
    }
  }

  async #connect(key: string, target: Target, session: Session<Track>): Promise<void> {
    const track = await this.#deps.acquireTrack();
    if (session.stopped) {
      track.stop();
      return;
    }
    session.track = track;
    const transcriber = this.#deps.createTranscriber(track, {
      onSegments: async (blocks) => {
        if (!this.#deps.isAvailable(target)) {
          await this.#end(key, session);
          return;
        }
        await this.#deps.write(target, blocks);
      },
      onEnded: () => void this.#end(key, session).catch((err) => log.catch(err)),
    });
    session.transcriber = transcriber;
    await transcriber.open();
    // `close()` returns at once on a resource still opening, so a stop that raced the connect is honoured here.
    if (session.stopped) {
      await transcriber.close();
      return;
    }
    session.started = true;
    transcriber.start();
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
