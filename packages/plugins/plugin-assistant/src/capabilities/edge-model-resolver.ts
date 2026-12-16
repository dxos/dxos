//
// Copyright 2025 DXOS.org
//

import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';

import { AnthropicResolver, ChatCompletionsAdapter, DeepSeekResolver, GeminiResolver } from '@dxos/ai/resolvers';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Credential from '@dxos/compute/Credential';
import { EdgeAiHttpClient } from '@dxos/edge-client';
import { BYOK_HEADER } from '@dxos/protocols';

import { ANTHROPIC_SOURCE, DEEPSEEK_SOURCE } from '../constants.ts';
import { makeEdgeAiClient } from '../util/edge-ai-client.ts';

/** Host stripped by {@link EdgeAiHttpClient}; only the request path reaches EDGE. */
const EDGE_SENTINEL_URL = 'http://edge.internal';

/**
 * An `HttpClient` whose requests carry the space's own API key for `source` (`X-BYOK`) when it holds one; a failed
 * lookup sends the request unchanged.
 */
const byokClient = (
  source: string,
): Layer.Layer<HttpClient.HttpClient, never, HttpClient.HttpClient | Credential.CredentialsService> =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const credentials = yield* Credential.CredentialsService;
      return HttpClient.mapRequestEffect(client, (request) =>
        Effect.tryPromise(() => credentials.queryCredentials({ service: source })).pipe(
          Effect.orElseSucceed((): Credential.ServiceCredential[] => []),
          Effect.map((matches) => {
            const apiKey = matches.find((credential) => credential.apiKey)?.apiKey;
            return apiKey ? HttpClientRequest.setHeader(request, BYOK_HEADER, apiKey) : request;
          }),
        ),
      );
    }),
  );

const edgeModelResolver = Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;

    const edgeAiClient = makeEdgeAiClient(manager);
    const getEdgeClient = edgeAiClient.get;

    // `apiUrl`/`baseUrl` are sentinels; `EdgeAiHttpClient` rewrites the request onto the EDGE
    // `/ai/generate/<service>` route. `byokClient` wraps that client to inject `X-BYOK`.
    const anthropicHttpClient = byokClient(ANTHROPIC_SOURCE).pipe(
      Layer.provide(EdgeAiHttpClient.layer(getEdgeClient, { service: 'anthropic' })),
    );
    const anthropicClient = AnthropicClient.layer({ apiUrl: EDGE_SENTINEL_URL }).pipe(
      Layer.provide(anthropicHttpClient),
    );
    const anthropicResolverLayer = AnthropicResolver.make().pipe(Layer.provide(anthropicClient));

    const deepSeekHttpClient = byokClient(DEEPSEEK_SOURCE).pipe(
      Layer.provide(EdgeAiHttpClient.layer(getEdgeClient, { service: 'deepseek' })),
    );
    const deepSeekClient = ChatCompletionsAdapter.clientLayer({
      baseUrl: EDGE_SENTINEL_URL,
      apiFormat: 'openai',
      provider: 'deepseek',
      // DeepSeek reports token usage on a streamed response only when asked; without it every
      // streamed request reaches the EDGE proxy's metering with no usage to commit.
      streamUsage: true,
    }).pipe(Layer.provide(deepSeekHttpClient));
    const deepSeekResolverLayer = DeepSeekResolver.make().pipe(Layer.provide(deepSeekClient));

    // No BYOK: Vertex authenticates with a service account rather than an API key, so EDGE's
    // credentials are the only ones.
    const geminiClient = ChatCompletionsAdapter.clientLayer({
      baseUrl: EDGE_SENTINEL_URL,
      apiFormat: 'openai',
      provider: 'vertex',
      // EDGE meters a streamed request on the usage reported in its final chunk.
      streamUsage: true,
    }).pipe(Layer.provide(EdgeAiHttpClient.layer(getEdgeClient, { service: 'vertex' })));
    const geminiResolverLayer = GeminiResolver.make().pipe(Layer.provide(geminiClient));

    yield* Effect.addFinalizer(() => Effect.sync(() => edgeAiClient.dispose()));
    return Capability.contributeAll(AppCapabilities.AiModelResolver, [
      anthropicResolverLayer,
      deepSeekResolverLayer,
      geminiResolverLayer,
    ]);
  }),
);

export default edgeModelResolver;
