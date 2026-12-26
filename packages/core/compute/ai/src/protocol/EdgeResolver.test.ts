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

import * as AiModelResolver from '../AiModelResolver.ts';
import * as Model from '../Model.ts';
import * as EdgeResolver from './EdgeResolver.ts';

describe('EdgeResolver', () => {
  it.effect(
    "sends the catalog's output limit, which EDGE may not know",
    Effect.fn(function* ({ expect }) {
      const bodies: unknown[] = [];
      const client = HttpClient.make((request) =>
        Effect.sync(() => {
          bodies.push(request.body._tag === 'Uint8Array' && JSON.parse(new TextDecoder().decode(request.body.body)));
          return HttpClientResponse.fromWeb(request, Response.json({ parts: [{ type: 'text', text: 'ok' }] }));
        }),
      );
      const resolver = EdgeResolver.make({ baseUrl: 'http://edge.test/ai' }).pipe(
        Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
      );

      yield* Effect.gen(function* () {
        const { languageModel } = yield* AiModelResolver.AiModelResolver;
        yield* LanguageModel.generateText({ prompt: 'hello' }).pipe(
          Effect.provide(languageModel(Model.gemini31ProPreview.id)),
        );
      }).pipe(Effect.provide(resolver));

      expect(bodies).toEqual([expect.objectContaining({ maxOutputTokens: 64_000 })]);
    }),
  );

  // Thinking is spent from the same limit, so EDGE's fallback can end a turn before its reply.
  test('every Gemini and Claude model that thinks names its output limit', ({ expect }) => {
    const unlimited = Model.servedOverProtocol().filter(
      ({ id, characteristics }) =>
        ['com.google', 'com.anthropic'].includes(Model.developer(id)) &&
        characteristics?.thinking &&
        characteristics.maxTokens === undefined,
    );
    expect(unlimited.map(({ label }) => label)).toEqual([]);
  });
});
