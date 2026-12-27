//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as AiModelResolver from '../../AiModelResolver.ts';
import { AiModelNotAvailableError } from '../../errors.ts';
import * as Model from '../../Model.ts';
import * as Provider from '../../Provider.ts';
import * as ChatCompletionsAdapter from '../ChatCompletionsAdapter.ts';

/** Developer authority of the model ids this resolver serves. */
const GOOGLE_DEVELOPER = 'com.google';

/**
 * Gemini resolver. Serves the edge-provider models whose id belongs to {@link GOOGLE_DEVELOPER}; Gemma
 * shares the authority but is catalogued only under the local providers, so the provider check leaves
 * it to them. EDGE serves Gemini through Vertex AI's OpenAI-compatible Chat Completions API, so this
 * reuses the chat-completions adapter; the caller supplies the configured
 * {@link ChatCompletionsAdapter.ChatCompletionsClient}, which decides the transport.
 */
export const make = () =>
  AiModelResolver.resolver(
    {
      name: 'Gemini',
    },

    Effect.gen(function* () {
      const clientLayer = Layer.succeed(
        ChatCompletionsAdapter.ChatCompletionsClient,
        yield* ChatCompletionsAdapter.ChatCompletionsClient,
      );
      return (model, options): Layer.Layer<LanguageModel.LanguageModel, AiModelNotAvailableError, never> => {
        if (options?.provider !== undefined && options.provider !== Provider.edge.id) {
          return Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model)));
        }
        const info = Model.get(Provider.edge.id, model);
        if (!info || Model.developer(model) !== GOOGLE_DEVELOPER) {
          return Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model)));
        }
        // A thinking Gemini cannot be switched off, so opting out asks for the least effort; otherwise, and for a
        // model the catalog does not mark as thinking, the provider's default effort applies.
        const thinking = !info.characteristics?.thinking || (options?.thinking ?? true);
        return ChatCompletionsAdapter.layer(info.backend, {
          body: thinking ? {} : { reasoning_effort: 'low' },
        }).pipe(Layer.provide(clientLayer));
      };
    }),
  );
