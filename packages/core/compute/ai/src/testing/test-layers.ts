//
// Copyright 2025 DXOS.org
//

import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';
import * as AnthropicLanguageModel from '@effect/ai-anthropic/AnthropicLanguageModel';
import type * as LanguageModel from 'effect/ai/LanguageModel';
import * as Config from 'effect/Config';
import type * as ConfigError from 'effect/Config';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';

import * as AiModelResolver from '../AiModelResolver.ts';
import type * as AiService from '../AiService.ts';
import { AiModelNotAvailableError } from '../errors.ts';
import * as Model from '../Model.ts';
import { EdgeResolver } from '../protocol/index.ts';
import * as Provider from '../Provider.ts';
import { ChatCompletionsAdapter, DeepSeekResolver, LMStudioResolver, OllamaResolver } from '../resolvers/index.ts';
import { LanguageModelFixture } from './model-fixture/index.ts';
import { tapHttpErrors } from './tap.ts';

export type AiServiceLayer = Layer.Layer<AiService.AiService, ConfigError.ConfigError, never>;

// TODO(burdon): Adapt Config to @dxos/config.

/**
 * Serves the catalog's Anthropic models with the Anthropic SDK, for the presets that call Anthropic directly or
 * through EDGE's pass-through proxy. The SDK is an optional peer of `@dxos/ai`, imported only here, so nothing
 * outside tests pulls it in; `AnthropicResolver` in `@dxos/ai-anthropic` is the full resolver for callers that
 * need one, and depends on this package, so it cannot be reused here.
 */
const anthropicTestResolver = AiModelResolver.resolver(
  { name: 'Anthropic (test)' },
  Effect.gen(function* () {
    const clientLayer = Layer.succeed(AnthropicClient.AnthropicClient, yield* AnthropicClient.AnthropicClient);
    return (model, options): Layer.Layer<LanguageModel.LanguageModel, AiModelNotAvailableError> => {
      const info = Model.get(Provider.edge.id, model);
      if (!info || Model.developer(model) !== 'com.anthropic') {
        return Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model)));
      }
      const thinks = info.characteristics?.thinking ?? false;
      const thinking = !thinks
        ? undefined
        : (options?.thinking ?? true)
          ? ({ type: 'adaptive', display: 'summarized' } as const)
          : ({ type: 'disabled' } as const);
      return AnthropicLanguageModel.layer({
        model: info.backend,
        config: { thinking, max_tokens: info.characteristics?.maxTokens },
      }).pipe(Layer.provide(clientLayer));
    };
  }),
);

export const TestRouter = AiModelResolver.buildAiService.pipe(
  Layer.provide(anthropicTestResolver),
  Layer.provide(LMStudioResolver.make()),
);

/**
 * AiService that directly accesses remote cloud providers.
 * API keys are taken from environment variables.
 */
export const DirectAiServiceLayer: AiServiceLayer = TestRouter.pipe(
  Layer.provide(
    AnthropicClient.layerConfig({
      // `DX_ANTHROPIC_API_KEY` (not `ANTHROPIC_API_KEY`, which breaks Claude Code) — see the
      // `regenerate-model-fixture` skill.
      apiKey: Config.Redacted('DX_ANTHROPIC_API_KEY').pipe(Config.withDefault(Redacted.make('not-a-real-key'))),
      // A provider 5xx or a 429 twenty minutes into a long scenario is the provider's, not the
      // scenario's; the app's own client retries these too.
      transformClient: (client) =>
        tapHttpErrors(client).pipe(HttpClient.retryTransient({ retryOn: 'response-only', times: 3 })),
    }),
  ),
  Layer.provide(FetchHttpClient.layer),
);

/**
 * Uses local EDGE AI-service instance (running on `localhost:8788`).
 */
export const LocalEdgeAiServiceLayer: AiServiceLayer = TestRouter.pipe(
  Layer.provide(
    AnthropicClient.layerConfig({
      apiUrl: Config.succeed('http://localhost:8788/provider/anthropic'),
    }),
  ),
  Layer.provide(FetchHttpClient.layer),
);

/**
 * Uses hosted EDGE AI-service instance.
 */
export const RemoteEdgeAiServiceLayer: AiServiceLayer = TestRouter.pipe(
  Layer.provide(
    AnthropicClient.layerConfig({
      apiUrl: Config.succeed('https://preview.dxos.network/ai/provider/anthropic'),
    }),
  ),
  Layer.provide(FetchHttpClient.layer),
);

/**
 * Speaks the AI protocol (`org.dxos.compute.ai-service`) to a local EDGE ai-service on `localhost:8788`, the way
 * Composer reaches EDGE, with no provider SDK.
 */
export const ProtocolLocalAiServiceLayer: AiServiceLayer = AiModelResolver.buildAiService.pipe(
  Layer.provide(EdgeResolver.make({ baseUrl: 'http://localhost:8788' })),
  Layer.provide(FetchHttpClient.layer),
);

/**
 * Uses a local Ollama instance (running on `localhost:11434`).
 *
 * Start ollama with CORS enabled:
 * ```bash
 * OLLAMA_ORIGINS="*" ollama serve
 * ```
 */
export const OllamaAiServiceLayer: AiServiceLayer = AiModelResolver.buildAiService.pipe(
  Layer.provide(OllamaResolver.make()),
  Layer.provide(FetchHttpClient.layer),
);

/**
 * Talks to DeepSeek directly over its OpenAI-compatible chat-completions API, bypassing EDGE, so the
 * resolver and the chat-completions adapter are exercised without an EDGE deployment or a HALO
 * identity. Keyed on `DEEPSEEK_API_KEY`; replaying a recorded fixture never reaches the client, so
 * the key is only needed to regenerate one.
 */
export const DeepSeekAiServiceLayer: AiServiceLayer = AiModelResolver.buildAiService.pipe(
  Layer.provide(DeepSeekResolver.make()),
  Layer.provide(
    Layer.unwrap(
      Effect.map(
        Config.Redacted('DEEPSEEK_API_KEY').pipe(Config.withDefault(Redacted.make('not-a-real-key'))),
        (apiKey) =>
          ChatCompletionsAdapter.clientLayer({
            baseUrl: 'https://api.deepseek.com',
            apiFormat: 'openai',
            provider: 'deepseek',
            streamUsage: true,
            transformClient: (client) =>
              tapHttpErrors(
                HttpClient.mapRequest(
                  client,
                  HttpClientRequest.setHeader('Authorization', `Bearer ${Redacted.value(apiKey)}`),
                ),
              ),
          }),
      ),
    ),
  ),
  Layer.provide(FetchHttpClient.layer),
);

export type AiServicePreset = 'direct' | 'deepseek' | 'edge-local' | 'edge-remote' | 'protocol-local' | 'ollama';

/**
 * Create an appropriate testing layer based on the preset.
 */
export const AiServiceTestingPreset = (preset: AiServicePreset): AiServiceLayer => {
  switch (preset) {
    case 'edge-local':
      return LocalEdgeAiServiceLayer;
    case 'edge-remote':
      return RemoteEdgeAiServiceLayer;
    case 'protocol-local':
      return ProtocolLocalAiServiceLayer;
    case 'ollama':
      return OllamaAiServiceLayer;
    case 'deepseek':
      return DeepSeekAiServiceLayer;
    case 'direct':
    default:
      return DirectAiServiceLayer;
  }
};

/**
 * AiService for testing.
 * Refer to {@link LanguageModelFixture} documentation for details on how memoization works.
 *
 * Defaults to the `direct` preset, which talks to the Anthropic API directly using the
 * `DX_ANTHROPIC_API_KEY` env var. Fixture regeneration (`DX_UPDATE_MODEL_FIXTURES=1`) therefore
 * requires `DX_ANTHROPIC_API_KEY` to be set — see the `regenerate-model-fixture` skill.
 */
export const TestAiService = ({
  disableMemoization = false,
  preset = 'direct',
  dynamicValuePatterns,
}: {
  disableMemoization?: boolean;
  preset?: AiServicePreset;
  /**
   * Patterns matching run-specific identifiers (e.g. `LanguageModelFixture.SPACE_ID_PATTERN`) to
   * canonicalize for memoized-conversation matching and substitute back on a cache hit. Opt-in.
   */
  dynamicValuePatterns?: readonly RegExp[];
} = {}) => {
  if (disableMemoization) {
    return AiServiceTestingPreset(preset);
  } else {
    return LanguageModelFixture.layerTest({ dynamicValuePatterns }).pipe(Layer.provide(AiServiceTestingPreset(preset)));
  }
};
