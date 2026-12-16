//
// Copyright 2026 DXOS.org
//

import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { AiModelResolver, AiService } from '@dxos/ai';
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

/** Proxies Anthropic requests through the EDGE-provided `FunctionsAiService`, BYOK-wrapped. */
const InternalAiServiceLayer = (functionsAiService: EdgeFunctionEnv.FunctionsAiService) => {
  // `apiUrl` is a sentinel — the request gets re-routed by the AI gateway in EDGE.
  const httpClient = Header.byokLayer('anthropic.com').pipe(
    Layer.provide(FunctionsAiHttpClient.layer(functionsAiService)),
  );
  const anthropicClient = AnthropicClient.layer({ apiUrl: 'http://internal/provider/anthropic' }).pipe(
    Layer.provide(httpClient),
  );
  const resolver = AnthropicResolver.make().pipe(Layer.provide(anthropicClient));
  return AiModelResolver.buildAiService.pipe(Layer.provide(resolver));
};
