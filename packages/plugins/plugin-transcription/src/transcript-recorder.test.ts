//
// Copyright 2026 DXOS.org
//

import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, expect, test } from 'vitest';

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

const setup = () => {
  const registry = Registry.make();
  const tracks: FakeTrack[] = [];
  const transcribers: FakeTranscriber[] = [];
  const written: string[] = [];
  const recorder = new TranscriptRecorder<string, FakeTrack>(registry, {
    acquireTrack: async () => {
      const track = new FakeTrack();
      tracks.push(track);
      return track;
    },
    createTranscriber: (_track, callbacks) => {
      const transcriber = new FakeTranscriber(callbacks);
      transcribers.push(transcriber);
      return transcriber;
    },
    write: async (target, blocks) => {
      written.push(...blocks.map((block) => `${target}:${block.text}`));
    },
  });
  const isRecording = (key: string) => registry.get(recorder.recordingAtom(key));
  return { recorder, tracks, transcribers, written, isRecording };
};

const until = async (condition: () => boolean) => {
  for (let attempt = 0; attempt < 100 && !condition(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  expect(condition()).toBe(true);
};

describe('TranscriptRecorder', () => {
  test('recording state belongs to the transcript, not to whoever toggled it', async ({ expect }) => {
    const { recorder, transcribers, isRecording } = setup();
    void recorder.toggle('echo://space/transcript', 'transcript');
    expect(isRecording('echo://space/transcript')).toBe(true);
    await until(() => transcribers.length === 1);
    transcribers[0].opened.wake();
    await until(() => transcribers[0].started);

    // A view that mounts later reads the same state.
    expect(isRecording('echo://space/transcript')).toBe(true);
    expect(isRecording('echo://space/other')).toBe(false);
  });

  test('stop ends the running session and releases the microphone', async ({ expect }) => {
    const { recorder, tracks, transcribers, isRecording } = setup();
    void recorder.toggle('key', 'transcript');
    await until(() => transcribers.length === 1);
    transcribers[0].opened.wake();
    await until(() => transcribers[0].started);

    await recorder.toggle('key', 'transcript');
    expect(isRecording('key')).toBe(false);
    expect(transcribers[0].closed).toBe(true);
    expect(tracks[0].stopped).toBe(true);
  });

  test('a stop while the session is still connecting closes it once connected', async ({ expect }) => {
    const { recorder, tracks, transcribers, isRecording } = setup();
    void recorder.start('key', 'transcript');
    await until(() => transcribers.length === 1);

    await recorder.stop('key');
    expect(isRecording('key')).toBe(false);
    transcribers[0].opened.wake();
    await until(() => transcribers[0].closed);
    expect(transcribers[0].started).toBe(false);
    expect(tracks[0].stopped).toBe(true);
  });

  test('segments are written to the transcript being recorded', async ({ expect }) => {
    const { recorder, transcribers, written } = setup();
    void recorder.start('key', 'transcript');
    await until(() => transcribers.length === 1);
    transcribers[0].opened.wake();
    await until(() => transcribers[0].started);

    await transcribers[0].callbacks.onSegments([{ _tag: 'transcript', started: '', text: 'hello' }]);
    expect(written).toEqual(['transcript:hello']);
  });

  test('a session the service ends clears the recording state', async ({ expect }) => {
    const { recorder, transcribers, isRecording } = setup();
    void recorder.start('key', 'transcript');
    await until(() => transcribers.length === 1);
    transcribers[0].opened.wake();
    await until(() => transcribers[0].started);

    transcribers[0].callbacks.onEnded?.('ended');
    await until(() => !isRecording('key'));
    expect(transcribers[0].closed).toBe(true);
  });
});
