//
// Copyright 2026 DXOS.org
//

import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { AiModelResolver, AiService, EdgeResolver } from '@dxos/ai';
import { AnthropicResolver } from '@dxos/ai/anthropic';
import * as Credential from '@dxos/compute/Credential';
import * as Service from '@dxos/compute/Service';
import { BYOK_HEADER, type EdgeFunctionEnv } from '@dxos/protocols';

import { FunctionsAiHttpClient } from '../functions-ai-http-client.ts';
import * as HostContext from './HostContext.ts';

/** Models through the host's AI proxy, with the space's own keys where it has them; unavailable without a proxy. */
export const ai = Service.provide(AiService.AiService, {
  lifecycle: 'application',
  requires: [Credential.CredentialsService],
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.AiProxy).pipe(
        Effect.map(Option.match({ onNone: () => AiService.notAvailable, onSome: InternalAiServiceLayer })),
      ),
    ),
});

/**
 * Anthropic's models through its own API and every other model EDGE serves through the AI protocol, both proxied by
 * the EDGE-provided `FunctionsAiService` and BYOK-wrapped.
 */
const InternalAiServiceLayer = (functionsAiService: EdgeFunctionEnv.FunctionsAiService) => {
  const proxy = FunctionsAiHttpClient.layer(functionsAiService);
  // `apiUrl` is a sentinel — the request gets re-routed by the AI gateway in EDGE.
  const httpClient = byokClient('anthropic.com').pipe(Layer.provide(proxy));
  const anthropicClient = AnthropicClient.layer({ apiUrl: `${PROXY_ORIGIN}/provider/anthropic` }).pipe(
    Layer.provide(httpClient),
  );
  const protocolResolver = EdgeResolver.make({
    baseUrl: PROXY_ORIGIN,
    client: (model) => {
      const source = EdgeResolver.byokSource(model);
      return source ? byokClient(source) : Layer.effect(HttpClient.HttpClient, HttpClient.HttpClient);
    },
  }).pipe(Layer.provide(proxy));
  // Chained above the protocol resolver, so the protocol serves the models Anthropic's resolver turns down.
  const resolver = AnthropicResolver.make().pipe(Layer.provide(anthropicClient), Layer.provide(protocolResolver));
  return AiModelResolver.buildAiService.pipe(Layer.provide(resolver));
};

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

/** The proxy routes on a request's path alone; a URL still needs an origin. */
const PROXY_ORIGIN = 'http://internal';
