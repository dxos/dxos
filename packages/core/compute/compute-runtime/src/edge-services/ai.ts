//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { AiModelResolver, AiService, EdgeResolver } from '@dxos/ai';
import * as Credential from '@dxos/compute/Credential';
import * as Service from '@dxos/compute/Service';
import { BYOK_HEADER, type EdgeFunctionEnv } from '@dxos/protocols';

import { FunctionsAiHttpClient } from '../functions-ai-http-client.ts';
import * as HostContext from './HostContext.ts';

/** Models through the host's AI binding, with the space's own keys where it has them; unavailable without a proxy. */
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
 * Every model EDGE serves, over the AI protocol through the EDGE-provided `FunctionsAiService`: the binding passes a
 * request to ai-service, which maps it onto the provider serving the model, so functions need no provider SDK.
 */
const InternalAiServiceLayer = (functionsAiService: EdgeFunctionEnv.FunctionsAiService) => {
  const resolver = EdgeResolver.make({
    baseUrl: PROXY_ORIGIN,
    // The space's own key for the model's developer rides along as `X-BYOK`; models without one use EDGE's.
    client: (model) => {
      const source = EdgeResolver.byokSource(model);
      return source ? byokClient(source) : Layer.effect(HttpClient.HttpClient, HttpClient.HttpClient);
    },
  }).pipe(Layer.provide(FunctionsAiHttpClient.layer(functionsAiService)));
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
