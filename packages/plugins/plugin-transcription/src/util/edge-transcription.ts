//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Socket from 'effect/socket/Socket';

import { TranscriptionProtocolClient, type TranscriptionService } from '@dxos/ai';
import { EdgeAiHttpClient } from '@dxos/edge-client';
import type * as EdgeAiClient from '@dxos/plugin-client/EdgeAiClient';

/** Host stripped by {@link EdgeAiHttpClient}; only the request path reaches EDGE. */
const EDGE_SENTINEL_URL = 'http://edge.internal';

/** Speech models through EDGE, over requests and sockets signed by the user's identity. */
export const edgeTranscriptionLayer = (
  edgeClient: EdgeAiClient.Handle,
): Layer.Layer<TranscriptionService.TranscriptionService> =>
  TranscriptionProtocolClient.layer({
    baseUrl: EDGE_SENTINEL_URL,
    socket: (path) =>
      Effect.tryPromise({
        try: () => edgeClient.get().aiSocketTarget(path),
        catch: (cause) => TranscriptionProtocolClient.networkError('stream', cause),
      }),
  }).pipe(
    Layer.provide(EdgeAiHttpClient.layer(edgeClient.get, { service: 'protocol' })),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
  );
