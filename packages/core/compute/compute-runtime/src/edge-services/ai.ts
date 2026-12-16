//
// Copyright 2026 DXOS.org
//

import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { AiModelResolver, AiService, EdgeResolver } from '@dxos/ai';
import { AnthropicResolver } from '@dxos/ai/anthropic';
import * as Credential from '@dxos/compute/Credential';
import * as Header from '@dxos/compute/Header';
import * as Service from '@dxos/compute/Service';
import { type EdgeFunctionEnv } from '@dxos/protocols';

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
  const httpClient = Header.byokLayer('anthropic.com').pipe(Layer.provide(proxy));
  const anthropicClient = AnthropicClient.layer({ apiUrl: `${PROXY_ORIGIN}/provider/anthropic` }).pipe(
    Layer.provide(httpClient),
  );
  const protocolResolver = EdgeResolver.make({
    baseUrl: PROXY_ORIGIN,
    client: (model) => {
      const source = EdgeResolver.byokSource(model);
      return source ? Header.byokLayer(source) : Layer.effect(HttpClient.HttpClient, HttpClient.HttpClient);
    },
  }).pipe(Layer.provide(proxy));
  // Chained above the protocol resolver, so the protocol serves the models Anthropic's resolver turns down.
  const resolver = AnthropicResolver.make().pipe(Layer.provide(anthropicClient), Layer.provide(protocolResolver));
  return AiModelResolver.buildAiService.pipe(Layer.provide(resolver));
};

/** The proxy routes on a request's path alone; a URL still needs an origin. */
const PROXY_ORIGIN = 'http://internal';
