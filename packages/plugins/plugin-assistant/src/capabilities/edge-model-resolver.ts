//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';

import { EdgeResolver } from '@dxos/ai/protocol';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Header from '@dxos/compute/Header';
import { EdgeAiHttpClient } from '@dxos/edge-client';
import * as EdgeAiClient from '@dxos/plugin-client/EdgeAiClient';

/** The `HttpClient` already in context, for a model whose developer takes no caller key. */
const sameClient = Layer.effect(HttpClient.HttpClient, HttpClient.HttpClient);

/**
 * Every model EDGE serves, over the provider-neutral AI protocol (`/ai/v1/generate`): EDGE maps each request onto the
 * provider serving the model, so Composer needs no provider SDK.
 */
const edgeModelResolver = Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;
    const edgeAiClient = EdgeAiClient.make(manager);

    const resolver = EdgeResolver.make({
      // The caller's own key for the model's developer rides along as `X-BYOK`; models without one use EDGE's.
      client: (model) => {
        const source = EdgeResolver.byokSource(model);
        return source !== undefined ? Header.byokLayer(source) : sameClient;
      },
    }).pipe(Layer.provide(EdgeAiHttpClient.layer(edgeAiClient.get, { service: 'protocol' })));

    yield* Effect.addFinalizer(() => Effect.sync(() => edgeAiClient.dispose()));
    return Capability.contributeAll(AppCapabilities.AiModelResolver, [resolver]);
  }),
);

export default edgeModelResolver;
