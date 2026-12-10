//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';

import { EdgeResolver } from '@dxos/ai';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Header from '@dxos/compute/Header';
import { EdgeAiHttpClient } from '@dxos/edge-client';

import { makeEdgeAiClient } from '../util/edge-ai-client.ts';

/** Host stripped by {@link EdgeAiHttpClient}; only the request path reaches EDGE. */
const EDGE_SENTINEL_URL = 'http://edge.internal';

/** Every EDGE model over the AI protocol: EDGE maps each request onto its provider, so Composer bundles no SDK. */
const edgeModelResolver = Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;

    const edgeAiClient = makeEdgeAiClient(manager);
    const resolverLayer = EdgeResolver.make({
      baseUrl: EDGE_SENTINEL_URL,
      client: (model) => {
        const source = EdgeResolver.byokSource(model);
        return source ? Header.byokLayer(source) : Layer.effect(HttpClient.HttpClient, HttpClient.HttpClient);
      },
    }).pipe(Layer.provide(EdgeAiHttpClient.layer(edgeAiClient.get, { service: 'protocol' })));

    yield* Effect.addFinalizer(() => Effect.sync(() => edgeAiClient.dispose()));
    return Capability.contributeAll(AppCapabilities.AiModelResolver, [resolverLayer]);
  }),
);

export default edgeModelResolver;
