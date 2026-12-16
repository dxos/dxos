//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { AiModelResolver, AiService } from '@dxos/ai';
import { EdgeResolver } from '@dxos/ai/protocol';
import * as Credential from '@dxos/compute/Credential';
import * as Header from '@dxos/compute/Header';
import * as Service from '@dxos/compute/Service';
import { type EdgeFunctionEnv } from '@dxos/protocols';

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

/** The `HttpClient` already in context, for a model whose developer takes no caller key. */
const sameClient = Layer.effect(HttpClient.HttpClient, HttpClient.HttpClient);

/**
 * Every model EDGE serves, over the AI protocol through the EDGE-provided `FunctionsAiService`: the binding passes a
 * request to ai-service, which maps it onto the provider serving the model, so functions need no provider SDK.
 */
const InternalAiServiceLayer = (functionsAiService: EdgeFunctionEnv.FunctionsAiService) => {
  const resolver = EdgeResolver.make({
    // The binding routes by path alone; the origin only makes the URL absolute.
    baseUrl: 'http://internal',
    // The space's own key for the model's developer rides along as `X-BYOK`; models without one use EDGE's.
    client: (model) => {
      const source = EdgeResolver.byokSource(model);
      return source !== undefined ? Header.byokLayer(source) : sameClient;
    },
  }).pipe(Layer.provide(FunctionsAiHttpClient.layer(functionsAiService)));
  return AiModelResolver.buildAiService.pipe(Layer.provide(resolver));
};
