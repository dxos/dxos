//
// Copyright 2026 DXOS.org
//

import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import { describe, onTestFinished, test } from 'vitest';

import { TranscriptionModel } from '@dxos/ai';
import { Trigger } from '@dxos/async';
import { type TranscriberCallbacks } from '@dxos/pipeline-transcription';
import { type Transcript } from '@dxos/types';

import { DirectTranscriber } from './direct-transcriber.ts';

/** 100 ms of sound. */
const SOUND = new Float32Array(1_600).fill(0.5);

describe('DirectTranscriber', () => {
  test('sends what was heard before the model was ready, and flush delivers the last words', async ({ expect }) => {
    const ready = new Trigger();
    const { transcriber, speak, utterances } = setup(countingModel({ ready }));
    transcriber.start();
    const opened = transcriber.open();
    await speak(SOUND);
    ready.wake();
    await opened;
    await speak(SOUND);
    await transcriber.flush();

    expect(utterances.at(-1)).toMatchObject({ final: true, text: '3200 samples', start: 0, end: 200 });
    expect(transcriber.startedAt).toBeDefined();
  });

  test('hears nothing while stopped, and starts again', async ({ expect }) => {
    const { transcriber, speak, utterances } = setup(countingModel());
    transcriber.start();
    await transcriber.open();
    await speak(SOUND);
    await transcriber.flush();
    await speak(SOUND);
    transcriber.start();
    await speak(SOUND);
    await transcriber.flush();

    expect(utterances.filter(({ final }) => final).map(({ text }) => text)).toEqual(['1600 samples', '1600 samples']);
  });

  test('keeps shown text and reconnects when the model is lost', async ({ expect }) => {
    const reconnected = new Trigger();
    const connections: boolean[] = [];
    const lost = new Trigger();
    let attempts = 0;
    const counting = countingModel();
    const { transcriber, speak, utterances } = setup(
      {
        ...counting,
        stream: (audio, options) =>
          Stream.suspend(() => {
            if (attempts++ > 0) {
              return counting.stream(audio, options);
            }
            return Stream.fromEffect(options?.onReady ?? Effect.void).pipe(
              Stream.drain,
              Stream.concat(
                audio.pipe(
                  Stream.take(1),
                  Stream.map(() => partial('hel')),
                ),
              ),
              Stream.concat(Stream.fail(networkError)),
            );
          }),
      },
      {
        onConnectedChange: (connected) => {
          connections.push(connected);
          if (!connected) {
            lost.wake();
          } else if (connections.length > 1) {
            reconnected.wake();
          }
        },
      },
    );
    transcriber.start();
    await transcriber.open();
    await speak(SOUND);
    await lost.wait();
    await speak(SOUND);
    await reconnected.wait();
    await transcriber.flush();

    expect(connections.slice(0, 3)).toEqual([true, false, true]);
    const finals = utterances.filter(({ final }) => final);
    expect(finals[0].text).toBe('hel');
    // Counted from the session's start, not from the second connection.
    expect(finals[1].start).toBeGreaterThan(0);
  });

  test('open rejects when the model cannot be reached', async ({ expect }) => {
    const { transcriber } = setup({ ...countingModel(), stream: () => Stream.fail(networkError) });
    transcriber.start();
    await expect(transcriber.open()).rejects.toThrow(/unreachable/);
  });
});

const networkError = AiError.make({
  module: 'test',
  method: 'stream',
  reason: new AiError.NetworkError({
    reason: 'TransportError',
    method: 'GET',
    url: '/v1/transcribe',
    description: 'unreachable',
  }),
});

const partial = (text: string): Transcript.Utterance => ({ _tag: 'utterance', id: text, final: false, text, start: 0 });

/** Answers each chunk with a partial, and the end of the audio with a final, saying how many samples it has heard. */
const countingModel = ({ ready }: { ready?: Trigger } = {}): TranscriptionModel.Service => ({
  stream: (audio, options) =>
    Stream.suspend(() => {
      const id = crypto.randomUUID();
      let samples = 0;
      const utterance = (final: boolean): Transcript.Utterance => ({
        ...partial(`${samples} samples`),
        id,
        final,
        end: samples / 16,
      });
      return Stream.fromEffect(
        Effect.promise(async () => ready?.wait()).pipe(Effect.andThen(options?.onReady ?? Effect.void)),
      ).pipe(
        Stream.drain,
        Stream.concat(
          audio.pipe(
            Stream.map((chunk) => {
              samples += chunk.length;
              return utterance(false);
            }),
          ),
        ),
        Stream.concat(Stream.sync(() => utterance(true))),
      );
    }),
  transcribe: () => Effect.succeed([]),
});

const setup = (model: TranscriptionModel.Service, callbacks: Partial<TranscriberCallbacks> = {}) => {
  let onSamples: ((samples: Float32Array) => void) | undefined;
  const capturing = new Trigger();
  const utterances: Transcript.Utterance[] = [];
  const transcriber = new DirectTranscriber(
    {
      capture: async (callback) => {
        onSamples = callback;
        capturing.wake();
        return { stop: async () => {} };
      },
      model: Layer.succeed(TranscriptionModel.TranscriptionModel, model),
    },
    { onUtterance: (utterance) => void utterances.push(utterance), ...callbacks },
  );
  onTestFinished(async () => {
    await transcriber.close();
  });
  const speak = async (samples: Float32Array) => {
    await capturing.wait();
    onSamples?.(samples);
  };
  return { transcriber, speak, utterances };
};
