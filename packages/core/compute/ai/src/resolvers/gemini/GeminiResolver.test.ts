//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import { test } from 'vitest';

import { invariant } from '@dxos/invariant';
import { DXN } from '@dxos/keys';

import * as AiModelResolver from '../../AiModelResolver.ts';
import * as AiService from '../../AiService.ts';
import * as Model from '../../Model.ts';
import * as Provider from '../../Provider.ts';
import * as ChatCompletionsAdapter from '../ChatCompletionsAdapter.ts';
import * as GeminiResolver from './GeminiResolver.ts';

const FLASH = 'com.google.model.gemini-3-5-flash.default';
const FLASH_LITE = 'com.google.model.gemini-3-5-flash-lite.default';
const GEMMA = 'com.google.model.gemma-4-12b.default';
const DEEPSEEK = 'com.deepseek.model.deepseek-v4-flash.default';

/** Request bodies the stub received, in order. */
type Captured = Record<string, unknown>[];

describe('GeminiResolver', () => {
  test('catalogs Gemini under the edge provider with the Vertex publisher prefix', ({ expect }) => {
    const info = Model.get(Provider.edge.id, DXN.make(FLASH));
    expect(info?.backend).toBe('google/gemini-3.5-flash');
    expect(Model.developer(DXN.make(FLASH))).toBe('com.google');
  });

  it.effect(
    'claims an edge Gemini model and sends its back-end name',
    Effect.fn(function* ({ expect }) {
      const body = yield* send(FLASH, { provider: Provider.edge.id });
      expect(body.model).toBe('google/gemini-3.5-flash');
      // The provider's default effort applies unless thinking is turned off.
      expect(body).not.toHaveProperty('reasoning_effort');
    }),
  );

  it.effect(
    'claims an edge Gemini model when no provider is named',
    Effect.fn(function* ({ expect }) {
      const body = yield* send(FLASH);
      expect(body.model).toBe('google/gemini-3.5-flash');
    }),
  );

  it.effect(
    'asks for low reasoning effort when thinking is off',
    Effect.fn(function* ({ expect }) {
      const body = yield* send(FLASH, { provider: Provider.edge.id, thinking: false });
      expect(body.reasoning_effort).toBe('low');
    }),
  );

  it.effect(
    'does not raise the effort of a model that is not marked as thinking',
    Effect.fn(function* ({ expect }) {
      const body = yield* send(FLASH_LITE, { provider: Provider.edge.id, thinking: false });
      expect(body.model).toBe('google/gemini-3.5-flash-lite');
      expect(body).not.toHaveProperty('reasoning_effort');
    }),
  );

  it.effect(
    'declines Gemma, which only the local providers serve',
    Effect.fn(function* ({ expect }) {
      const error = yield* declined(GEMMA, { provider: Provider.edge.id });
      expect(error.message).toContain('AI Model not available');
      const local = yield* declined(GEMMA, { provider: Provider.ollama.id });
      expect(local.message).toContain('AI Model not available');
    }),
  );

  it.effect(
    'declines a Gemini model requested from another provider',
    Effect.fn(function* ({ expect }) {
      const error = yield* declined(FLASH, { provider: Provider.ollama.id });
      expect(error.message).toContain('AI Model not available');
    }),
  );

  it.effect(
    "declines another developer's edge model",
    Effect.fn(function* ({ expect }) {
      const error = yield* declined(DEEPSEEK, { provider: Provider.edge.id });
      expect(error.message).toContain('AI Model not available');
    }),
  );
});

/** An AiService whose only resolver is Gemini, over a client that records each request and answers `ok`. */
const serviceLayer = (captured: Captured) => {
  const stub = HttpClient.make((request) =>
    Effect.gen(function* () {
      const body = request.body;
      invariant(body._tag === 'Uint8Array', `unexpected request body: ${body._tag}`);
      captured.push(JSON.parse(new TextDecoder().decode(body.body)));
      return HttpClientResponse.fromWeb(
        request,
        new Response(
          JSON.stringify({
            id: 'test',
            object: 'chat.completion',
            created: 0,
            model: 'test',
            choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    }),
  );
  const clientLayer = ChatCompletionsAdapter.clientLayer({
    baseUrl: 'http://test',
    apiFormat: 'openai',
    provider: 'vertex',
  }).pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, stub)));
  return AiModelResolver.buildAiService.pipe(Layer.provide(GeminiResolver.make()), Layer.provide(clientLayer));
};

/** Asks the resolved model for one reply and returns the request body it sent. */
const send = (model: string, options?: AiService.ResolveOptions) =>
  Effect.gen(function* () {
    const captured: Captured = [];
    yield* LanguageModel.generateText({ prompt: 'hi' }).pipe(
      Effect.provide(AiService.languageModel(model, options).pipe(Layer.provide(serviceLayer(captured)))),
    );
    invariant(captured.length === 1, `expected one request, got ${captured.length}`);
    return captured[0];
  });

/** The error raised when the resolver declines the model. */
const declined = (model: string, options?: AiService.ResolveOptions) =>
  LanguageModel.generateText({ prompt: 'hi' }).pipe(
    Effect.provide(AiService.languageModel(model, options).pipe(Layer.provide(serviceLayer([])))),
    Effect.flip,
  );
