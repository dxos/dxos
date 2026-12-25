//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import { describe, test } from 'vitest';

import { AiService } from '@dxos/ai';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type Transcript } from '@dxos/types';

import { correctWithLanguageModel } from './correction-llm.ts';

const line = (id: string, text: string): Transcript.Line => ({
  _tag: 'utterance',
  id,
  final: true,
  text,
  start: 0,
  entities: [],
});

/** Minimal `AiService` whose `generateObject` returns a fixed payload (no network). */
const mockAiService = (object: unknown): Layer.Layer<AiService.AiService> =>
  Layer.succeed(
    AiService.AiService,
    AiService.make({
      languageModel: () =>
        Layer.succeed(LanguageModel.LanguageModel, {
          generateText: () => Effect.succeed({ text: '', content: [] }),
          generateObject: () => Effect.succeed({ value: object, content: [] }),
          streamText: () => Stream.empty,
        } as any),
    }) as any,
  );

describe('correctWithLanguageModel', () => {
  test('maps the model output to corrections of the utterances it changed', async ({ expect }) => {
    const lines = [line('u0', 'years,'), line('u1', 'maybe a bit longer'), line('u2', 'Right.')];
    const layer = mockAiService({
      fragments: [
        { index: 0, corrected: 'Years.' },
        { index: 1, corrected: 'Maybe a bit longer.' },
        { index: 2, corrected: 'Right.' },
        { index: 7, corrected: 'No such fragment.' },
      ],
    });

    const result = await EffectEx.runPromise(correctWithLanguageModel(lines).pipe(Effect.provide(layer)));
    expect(result).toEqual([
      { _tag: 'correction', utterance: 'u0', text: 'Years.' },
      { _tag: 'correction', utterance: 'u1', text: 'Maybe a bit longer.' },
    ]);
  });
});
