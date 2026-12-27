//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Socket from 'effect/socket/Socket';

import { TranscriptionProtocolClient, TranscriptionService } from '@dxos/ai';
import * as Service from '@dxos/compute/Service';
import { type EdgeFunctionEnv } from '@dxos/protocols';

import { FunctionsAiHttpClient } from '../functions-ai-http-client.ts';
import * as HostContext from './HostContext.ts';

/** Speech models through the host's AI binding, for whole recordings only: nothing on EDGE produces live audio. */
export const transcription = Service.provide(TranscriptionService.TranscriptionService, {
  lifecycle: 'application',
  requires: [],
  make: () =>
    Layer.unwrap(
      Effect.serviceOption(HostContext.AiProxy).pipe(
        Effect.map(
          Option.match({ onNone: () => TranscriptionService.notAvailable, onSome: transcriptionServiceLayer }),
        ),
      ),
    ),
});

const transcriptionServiceLayer = (functionsAiService: EdgeFunctionEnv.FunctionsAiService) =>
  TranscriptionProtocolClient.layer({ baseUrl: PROXY_ORIGIN }).pipe(
    Layer.provide(FunctionsAiHttpClient.layer(functionsAiService)),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
  );

/** The proxy routes by path alone, so only the path of a request matters. */
const PROXY_ORIGIN = 'http://internal';
