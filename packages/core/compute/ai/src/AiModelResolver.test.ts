//
// Copyright 2025 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { DXN } from '@dxos/keys';

import * as AiModelResolver from './AiModelResolver.ts';
import * as AiService from './AiService.ts';
import { AiModelNotAvailableError } from './errors.ts';
import * as ScriptedLanguageModel from './testing/ScriptedLanguageModel.ts';

const SONNET = DXN.make('com.anthropic.model.claude-sonnet-4-6.default');
const GEMMA = DXN.make('com.google.model.gemma-3-27b.default');

/** A resolver that serves one model, answering with its own name so a test can tell which resolver ran. */
const serving = (name: string, model: DXN.DXN) =>
  AiModelResolver.resolver(
    { name },
    Effect.succeed((requested: DXN.DXN) =>
      requested === model
        ? ScriptedLanguageModel.layer([{ parts: [ScriptedLanguageModel.text(name)] }])
        : Layer.unwrap(Effect.fail(new AiModelNotAvailableError(requested))),
    ),
  );

const TestRouter = AiModelResolver.buildAiService.pipe(
  Layer.provide(serving('Anthropic', SONNET)),
  Layer.provide(serving('LM Studio', GEMMA)),
);

const answer = Effect.gen(function* () {
  const model = yield* LanguageModel.LanguageModel;
  const response = yield* model.generateText({ prompt: 'hello' });
  return response.text;
});

describe('AiModelResolver', () => {
  it.effect('resolves a model the outer resolver serves', () =>
    answer.pipe(
      Effect.provide(AiService.languageModel(DXN.getName(SONNET)).pipe(Layer.provide(TestRouter))),
      Effect.map((text) => expect(text).toBe('Anthropic')),
    ),
  );

  it.effect('falls through to the resolver upstream', () =>
    answer.pipe(
      Effect.provide(AiService.languageModel(DXN.getName(GEMMA)).pipe(Layer.provide(TestRouter))),
      Effect.map((text) => expect(text).toBe('LM Studio')),
    ),
  );
});
