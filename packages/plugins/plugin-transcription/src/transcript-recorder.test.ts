//
// Copyright 2026 DXOS.org
//

import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import { Trigger } from '@dxos/async';
import { type Transcriber, type TranscriberCallbacks } from '@dxos/pipeline-transcription';

import { TranscriptRecorder } from './transcript-recorder.ts';

class FakeTrack {
  stopped = false;
  stop(): void {
    this.stopped = true;
  }
}

class FakeTranscriber implements Transcriber {
  readonly opened = new Trigger();
  started = false;
  closed = false;
  constructor(readonly callbacks: TranscriberCallbacks) {}
  async open(): Promise<void> {
    await this.opened.wait();
  }
  async close(): Promise<void> {
    this.closed = true;
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.started = false;
  }
  async flush(): Promise<void> {}
  abort(): void {}
}

const setup = ({ acquireError }: { acquireError?: Error } = {}) => {
  const registry = Registry.make();
  const tracks: FakeTrack[] = [];
  const created = new Trigger<FakeTranscriber>();
  const written: string[] = [];
  const recorder = new TranscriptRecorder<string, FakeTrack>({
    acquireTrack: async () => {
      if (acquireError) {
        throw acquireError;
      }
      const track = new FakeTrack();
      tracks.push(track);
      return track;
    },
    createTranscriber: (_track, callbacks) => {
      const transcriber = new FakeTranscriber(callbacks);
      created.wake(transcriber);
      return transcriber;
    },
    write: async (target, blocks) => {
      written.push(...blocks.map((block) => `${target}:${block.text}`));
    },
  });
  const isRecording = (key: string) => registry.get(recorder.recordingAtom(key));
  return { registry, recorder, tracks, created, written, isRecording };
};

describe('TranscriptRecorder', () => {
  test('recording state belongs to the transcript, not to whoever toggled it', async ({ expect }) => {
    const { recorder, created, isRecording } = setup();
    const toggling = recorder.toggle('echo://space/transcript', 'transcript');
    expect(isRecording('echo://space/transcript')).toBe(true);
    (await created.wait()).opened.wake();
    await toggling;

    // A view that mounts later reads the same state.
    expect(isRecording('echo://space/transcript')).toBe(true);
    expect(isRecording('echo://space/other')).toBe(false);
  });

  test('a mounted view sees recording start and stop', async ({ expect }) => {
    const { registry, recorder, created } = setup();
    const seen: boolean[] = [];
    const unsubscribe = registry.subscribe(recorder.recordingAtom('key'), (value) => seen.push(value), {
      immediate: true,
    });
    const starting = recorder.start('key', 'transcript');
    (await created.wait()).opened.wake();
    await starting;
    await recorder.stop('key');
    unsubscribe();
    expect(seen).toEqual([false, true, false]);
  });

  test('stop ends the running session and releases the microphone', async ({ expect }) => {
    const { recorder, tracks, created, isRecording } = setup();
    const starting = recorder.toggle('key', 'transcript');
    const transcriber = await created.wait();
    transcriber.opened.wake();
    await starting;
    expect(transcriber.started).toBe(true);

    await recorder.toggle('key', 'transcript');
    expect(isRecording('key')).toBe(false);
    expect(transcriber.closed).toBe(true);
    expect(tracks[0].stopped).toBe(true);
  });

  test('a stop while the session is still connecting closes it once connected', async ({ expect }) => {
    const { recorder, tracks, created, isRecording } = setup();
    const starting = recorder.start('key', 'transcript');
    const transcriber = await created.wait();

    await recorder.stop('key');
    expect(isRecording('key')).toBe(false);
    transcriber.opened.wake();
    await starting;
    expect(transcriber.closed).toBe(true);
    expect(transcriber.started).toBe(false);
    expect(tracks[0].stopped).toBe(true);
  });

  test('a failed connect rejects and clears the recording state', async ({ expect }) => {
    const { recorder, isRecording } = setup({ acquireError: new Error('denied') });
    await expect(recorder.start('key', 'transcript')).rejects.toThrow('denied');
    expect(isRecording('key')).toBe(false);
  });

  test('segments are written to the transcript being recorded', async ({ expect }) => {
    const { recorder, created, written } = setup();
    const starting = recorder.start('key', 'transcript');
    const transcriber = await created.wait();
    transcriber.opened.wake();
    await starting;

    await transcriber.callbacks.onSegments([{ _tag: 'transcript', started: '', text: 'hello' }]);
    expect(written).toEqual(['transcript:hello']);
  });

  test('a session the service ends clears the recording state', async ({ expect }) => {
    const { recorder, created, isRecording } = setup();
    const starting = recorder.start('key', 'transcript');
    const transcriber = await created.wait();
    transcriber.opened.wake();
    await starting;

    transcriber.callbacks.onEnded?.('ended');
    expect(isRecording('key')).toBe(false);
    expect(transcriber.closed).toBe(true);
  });
});
