//
// Copyright 2026 DXOS.org
//

import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import { Trigger, TriggerState } from '@dxos/async';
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
  readonly events: string[] = [];
  openError?: Error;
  closeError?: Error;
  opening = false;
  started = false;
  closed = false;
  constructor(readonly callbacks: TranscriberCallbacks) {}
  async open(): Promise<void> {
    this.opening = true;
    await this.opened.wait();
    this.opening = false;
    if (this.openError) {
      throw this.openError;
    }
  }
  // Like `Resource.close()`, a close during `open()` does nothing.
  async close(): Promise<void> {
    this.events.push('close');
    if (this.closeError) {
      throw this.closeError;
    }
    if (!this.opening) {
      this.closed = true;
    }
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.started = false;
  }
  async flush(): Promise<void> {
    this.events.push('flush');
  }
  abort(): void {}
}

const setup = ({ acquireError, acquireGate }: { acquireError?: Error; acquireGate?: Trigger } = {}) => {
  const registry = Registry.make();
  const tracks: FakeTrack[] = [];
  const created = new Trigger<FakeTranscriber>();
  const written: string[] = [];
  const removed = new Set<string>();
  const recorder = new TranscriptRecorder<string, FakeTrack>({
    acquireTrack: async () => {
      await acquireGate?.wait();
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
    isAvailable: (target) => !removed.has(target),
    write: async (target, blocks) => {
      written.push(...blocks.map((block) => `${target}:${block.text}`));
    },
  });
  const isRecording = (key: string) => registry.get(recorder.recordingAtom(key));
  return { registry, recorder, tracks, created, written, removed, isRecording };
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
    expect(transcriber.closed).toBe(false);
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

  test('a stopped start that fails later leaves its replacement running', async ({ expect }) => {
    const { recorder, tracks, created, isRecording } = setup();
    const startingOld = recorder.start('key', 'transcript');
    const oldTranscriber = await created.wait();
    created.reset();
    await recorder.stop('key');

    const startingNew = recorder.start('key', 'transcript');
    const newTranscriber = await created.wait();
    newTranscriber.opened.wake();
    await startingNew;

    oldTranscriber.openError = new Error('connect failed');
    oldTranscriber.opened.wake();
    await expect(startingOld).rejects.toThrow('connect failed');
    expect(isRecording('key')).toBe(true);
    expect(newTranscriber.started).toBe(true);
    expect(tracks[1].stopped).toBe(false);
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
    await expect.poll(() => transcriber.closed).toBe(true);
  });

  test('stop delivers the last utterance before it closes the session', async ({ expect }) => {
    const { recorder, created } = setup();
    const starting = recorder.start('key', 'transcript');
    const transcriber = await created.wait();
    transcriber.opened.wake();
    await starting;

    await recorder.stop('key');
    expect(transcriber.events).toEqual(['flush', 'close']);
  });

  test('a stop while the microphone is opening releases it and never connects', async ({ expect }) => {
    const acquireGate = new Trigger();
    const { recorder, tracks, created, isRecording } = setup({ acquireGate });
    const starting = recorder.start('key', 'transcript');
    await recorder.stop('key');
    expect(isRecording('key')).toBe(false);

    acquireGate.wake();
    await starting;
    expect(tracks[0].stopped).toBe(true);
    expect(created.state).toBe(TriggerState.WAITING);
  });

  test('a connect that fails after the microphone opened releases it', async ({ expect }) => {
    const { recorder, tracks, created, isRecording } = setup();
    const starting = recorder.start('key', 'transcript');
    const transcriber = await created.wait();
    transcriber.openError = new Error('join failed');
    transcriber.opened.wake();
    await expect(starting).rejects.toThrow('join failed');
    expect(isRecording('key')).toBe(false);
    expect(tracks[0].stopped).toBe(true);
  });

  test('a failed connect reports its own error even when cleanup also fails', async ({ expect }) => {
    const { recorder, created, isRecording } = setup();
    const starting = recorder.start('key', 'transcript');
    const transcriber = await created.wait();
    transcriber.openError = new Error('join failed');
    transcriber.closeError = new Error('leave failed');
    transcriber.opened.wake();
    await expect(starting).rejects.toThrow('join failed');
    expect(isRecording('key')).toBe(false);
  });

  test('a removed transcript ends its recording instead of dropping segments', async ({ expect }) => {
    const { recorder, created, written, removed, isRecording, tracks } = setup();
    const starting = recorder.start('key', 'transcript');
    const transcriber = await created.wait();
    transcriber.opened.wake();
    await starting;

    removed.add('transcript');
    await transcriber.callbacks.onSegments([{ _tag: 'transcript', started: '', text: 'hello' }]);
    expect(written).toEqual([]);
    expect(isRecording('key')).toBe(false);
    expect(tracks[0].stopped).toBe(true);
  });

  test('close stops every recording even when one fails to close', async ({ expect }) => {
    const { recorder, created, isRecording, tracks } = setup();
    const startingA = recorder.start('a', 'transcript-a');
    const transcriberA = await created.wait();
    created.reset();
    transcriberA.opened.wake();
    await startingA;
    const startingB = recorder.start('b', 'transcript-b');
    const transcriberB = await created.wait();
    transcriberB.opened.wake();
    await startingB;
    expect(isRecording('a') && isRecording('b')).toBe(true);

    transcriberA.closeError = new Error('leave failed');
    await recorder.close();
    expect(isRecording('a') || isRecording('b')).toBe(false);
    expect(tracks.every((track) => track.stopped)).toBe(true);
    expect(transcriberB.closed).toBe(true);
  });
});
