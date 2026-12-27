//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as AiError from 'effect/ai/AiError';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Socket from 'effect/socket/Socket';
import * as Stream from 'effect/Stream';

import { type DXN } from '@dxos/keys';

import { AiModelNotAvailableError } from '../errors.ts';
import * as Model from '../Model.ts';
import * as TranscriptionModel from '../TranscriptionModel.ts';
import * as TranscriptionService from '../TranscriptionService.ts';
import * as AiProtocol from './AiProtocol.ts';
import * as AiProtocolClient from './AiProtocolClient.ts';
import * as TranscriptionProtocol from './TranscriptionProtocol.ts';

const MODULE = 'TranscriptionProtocolClient';

/** Where to open one live socket; credentials travel as a subprotocol, the only header a browser can set. */
export type SocketTarget = { readonly url: string; readonly protocols?: string[] };

export type Options = {
  /** Origin and path the routes hang under, for the `HttpClient` in context. */
  readonly baseUrl?: string;
  /** Resolves the target of one live session for a path and query; without it only recordings are transcribed. */
  readonly socket?: (path: string) => Effect.Effect<SocketTarget, AiError.AiError>;
};

const decodeServerMessage = Schema.decodeUnknownEffect(Schema.fromJsonString(TranscriptionProtocol.ServerMessage));
const decodeTranscribeResponse = Schema.decodeUnknownEffect(TranscriptionProtocol.TranscribeResponse);
const decodeErrorResponse = Schema.decodeUnknownOption(Schema.fromJsonString(AiProtocol.ErrorResponse));

const FINISH = JSON.stringify({ type: 'finish' } satisfies TranscriptionProtocol.ClientMessage);

/** Builds the network failure of one of the routes, for a caller that resolves a {@link SocketTarget}. */
export const networkError = (method: string, cause: unknown): AiError.AiError =>
  AiError.make({
    module: MODULE,
    method,
    reason: new AiError.NetworkError({
      reason: 'TransportError',
      method: method === 'stream' ? 'GET' : 'POST',
      url: TranscriptionProtocol.TRANSCRIBE_PATH,
      description: cause instanceof Error ? cause.message : String(cause),
      cause,
    }),
  });

const invalidResponse = (method: string, description: string): AiError.AiError =>
  AiError.make({ module: MODULE, method, reason: new AiError.InvalidResponseError({ description }) });

const routePath = (model: DXN.DXN): string =>
  `${TranscriptionProtocol.TRANSCRIBE_PATH}?${new URLSearchParams({ [TranscriptionProtocol.MODEL_PARAM]: model })}`;

const makeStream =
  (
    model: DXN.DXN,
    openTarget: NonNullable<Options['socket']>,
    webSocket: Socket.WebSocketConstructor['Service'],
  ): TranscriptionModel.Service['stream'] =>
  (audio, options) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const toError = (cause: unknown) => networkError('stream', cause);
        const target = yield* openTarget(routePath(model));
        const socket = yield* Socket.makeWebSocket(target.url, { protocols: target.protocols }).pipe(
          Effect.provideService(Socket.WebSocketConstructor, webSocket),
        );
        const reader = yield* socket.reader.pipe(Effect.mapError(toError));
        const writer = yield* socket.writer;
        const ready = yield* Deferred.make<void>();

        const received = Stream.fromIterableEffectRepeat(reader.pull.pipe(Effect.mapError(toError))).pipe(
          Stream.mapEffect((frame) =>
            decodeServerMessage(typeof frame === 'string' ? frame : new TextDecoder().decode(frame)).pipe(
              Effect.mapError((error) => invalidResponse('stream', error.message)),
            ),
          ),
          Stream.takeUntil((message) => message.type === 'finished'),
          Stream.mapEffect((message) =>
            Effect.gen(function* () {
              switch (message.type) {
                case 'ready': {
                  yield* options?.onReady ?? Effect.void;
                  yield* Deferred.succeed(ready, undefined);
                  return [];
                }
                case 'utterance':
                  return [message.utterance];
                case 'finished':
                  return [];
                case 'error':
                  return yield* Effect.fail(AiProtocolClient.toAiError('stream', message.error, model));
              }
            }),
          ),
          Stream.flattenIterable,
        );

        const send = (chunk: Uint8Array | string) => writer.write(chunk).pipe(Effect.mapError(toError));
        const sent = Deferred.await(ready).pipe(
          Effect.andThen(
            Stream.runForEach(audio, (samples) =>
              send(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)),
            ),
          ),
          Effect.andThen(send(FINISH)),
        );

        // Halting on the left ends the session at `finished`, whatever the sender is doing.
        return Stream.merge(received, Stream.fromEffectDrain(sent), { haltStrategy: 'left' });
      }),
    );

const makeTranscribe =
  (model: DXN.DXN, baseUrl: string, httpClient: HttpClient.HttpClient): TranscriptionModel.Service['transcribe'] =>
  ({ data, mediaType }) =>
    Effect.gen(function* () {
      const response = yield* httpClient
        .execute(
          HttpClientRequest.post(`${baseUrl}${routePath(model)}`).pipe(
            HttpClientRequest.bodyUint8Array(data, mediaType),
          ),
        )
        .pipe(Effect.mapError((error) => networkError('transcribe', error)));
      if (response.status >= 400) {
        const body = yield* response.text.pipe(Effect.orElseSucceed(() => ''));
        const error = Option.match(decodeErrorResponse(body), {
          onNone: () =>
            AiProtocol.makeError('upstream', body || `HTTP ${response.status}`, { status: response.status }),
          onSome: ({ error }) => error,
        });
        return yield* Effect.fail(AiProtocolClient.toAiError('transcribe', error, model));
      }
      const { utterances } = yield* response.json.pipe(
        Effect.flatMap(decodeTranscribeResponse),
        Effect.mapError((error) => invalidResponse('transcribe', error.message)),
      );
      return utterances;
    });

/** A `TranscriptionModel` that speaks the transcription protocol for one catalog model. */
export const modelLayer = (
  model: DXN.DXN,
  options: Options = {},
): Layer.Layer<TranscriptionModel.TranscriptionModel, never, HttpClient.HttpClient | Socket.WebSocketConstructor> =>
  Layer.effect(
    TranscriptionModel.TranscriptionModel,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      const webSocket = yield* Socket.WebSocketConstructor;
      return {
        stream: options.socket
          ? makeStream(model, options.socket, webSocket)
          : () => Stream.fail(networkError('stream', 'Live transcription is not available here.')),
        transcribe: makeTranscribe(model, options.baseUrl ?? '', httpClient),
      };
    }),
  );

/** A `TranscriptionService` serving every model in `Model.transcriptionModels` through EDGE. */
export const layer = (
  options: Options = {},
): Layer.Layer<TranscriptionService.TranscriptionService, never, HttpClient.HttpClient | Socket.WebSocketConstructor> =>
  Layer.effect(
    TranscriptionService.TranscriptionService,
    Effect.gen(function* () {
      const context = yield* Effect.context<HttpClient.HttpClient | Socket.WebSocketConstructor>();
      return {
        transcriptionModel: (model) =>
          Model.transcriptionModels.some((entry) => entry.id === model)
            ? modelLayer(model, options).pipe(Layer.provide(Layer.succeedContext(context)))
            : Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model))),
      };
    }),
  );
