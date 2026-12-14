//
// Copyright 2025 DXOS.org
//

import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';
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
import {
  AnthropicResolver,
  ChatCompletionsAdapter,
  DeepSeekResolver,
  GeminiResolver,
  LMStudioResolver,
  OllamaResolver,
} from '../resolvers/index.ts';
import { LanguageModelFixture } from './model-fixture/index.ts';
import { tapHttpErrors } from './tap.ts';

export type AiServiceLayer = Layer.Layer<AiService.AiService, ConfigError.ConfigError, never>;

// TODO(burdon): Adapt Config to @dxos/config.

export const TestRouter = AiModelResolver.buildAiService.pipe(
  Layer.provide(AnthropicResolver.make()),
  Layer.provide(LMStudioResolver.make()),
  // Layer.provide(OpenAiResolver.OpenAiResolver),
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
 * Uses a local EDGE AI-service instance: `localhost:8788`, or the base URL in `DX_EDGE_AI_URL` (e.g.
 * `http://localhost:8787/ai` when the AI service runs inside the local EDGE worker).
 */
export const LocalEdgeAiServiceLayer: AiServiceLayer = TestRouter.pipe(
  Layer.provide(
    AnthropicClient.layerConfig({
      apiUrl: Config.String('DX_EDGE_AI_URL').pipe(
        Config.withDefault('http://localhost:8788'),
        Config.map((url) => `${url.replace(/\/$/, '')}/provider/anthropic`),
      ),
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

/**
 * Talks to Gemini on Vertex AI directly over its OpenAI-compatible chat-completions API, bypassing
 * EDGE. Vertex authenticates with an OAuth access token rather than an API key: set
 * `VERTEX_ACCESS_TOKEN` (`gcloud auth print-access-token`) and `VERTEX_PROJECT`. Replaying a recorded
 * fixture never reaches the client, so both are only needed to regenerate one.
 */
export const GeminiAiServiceLayer: AiServiceLayer = AiModelResolver.buildAiService.pipe(
  Layer.provide(GeminiResolver.make()),
  Layer.provide(
    Layer.unwrap(
      Effect.map(
        Config.all({
          accessToken: Config.Redacted('VERTEX_ACCESS_TOKEN').pipe(
            Config.withDefault(Redacted.make('not-a-real-token')),
          ),
          project: Config.String('VERTEX_PROJECT').pipe(Config.withDefault('not-a-real-project')),
        }),
        ({ accessToken, project }) =>
          ChatCompletionsAdapter.clientLayer({
            // Gemini is served only from Vertex's `global` location for this deployment.
            baseUrl: `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/endpoints/openapi`,
            apiFormat: 'openai',
            provider: 'vertex',
            streamUsage: true,
            transformClient: (client) =>
              tapHttpErrors(
                HttpClient.mapRequest(client, (request) =>
                  request.pipe(
                    // Vertex serves chat completions under the endpoint itself, without the `/v1`
                    // segment the adapter appends for OpenAI-format servers.
                    HttpClientRequest.updateUrl((url) => url.replace(/\/v1\/chat\/completions$/, '/chat/completions')),
                    HttpClientRequest.setHeader('Authorization', `Bearer ${Redacted.value(accessToken)}`),
                  ),
                ),
              ),
          }),
      ),
    ),
  ),
  Layer.provide(FetchHttpClient.layer),
);

export type AiServicePreset = 'direct' | 'deepseek' | 'gemini' | 'edge-local' | 'edge-remote' | 'ollama';

/**
 * Create an appropriate testing layer based on the preset.
 */
export const AiServiceTestingPreset = (preset: AiServicePreset): AiServiceLayer => {
  switch (preset) {
    case 'edge-local':
      return LocalEdgeAiServiceLayer;
    case 'edge-remote':
      return RemoteEdgeAiServiceLayer;
    case 'ollama':
      return OllamaAiServiceLayer;
    case 'deepseek':
      return DeepSeekAiServiceLayer;
    case 'gemini':
      return GeminiAiServiceLayer;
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
