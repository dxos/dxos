//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Socket from 'effect/socket/Socket';
import * as Stream from 'effect/Stream';

import * as Model from '../Model.ts';
import * as TranscriptionModel from '../TranscriptionModel.ts';
import * as TranscriptionService from '../TranscriptionService.ts';
import type * as TranscriptionProtocol from './TranscriptionProtocol.ts';
import * as TranscriptionProtocolClient from './TranscriptionProtocolClient.ts';

const FRAME = new Int16Array([1, 2, 3]);

/** The server's end of one live socket. */
type Server = {
  readonly target: { url: string; protocols: unknown };
  readonly received: unknown[];
  readonly send: (message: TranscriptionProtocol.ServerMessage) => void;
  readonly close: () => void;
};

describe('TranscriptionProtocolClient', () => {
  it.effect('sends audio once ready and ends after the last utterance', () =>
    Effect.gen(function* () {
      const servers: Server[] = [];
      const utterances = yield* TranscriptionModel.stream(Stream.make(FRAME, FRAME)).pipe(
        Stream.runCollect,
        Effect.provide(
          liveLayer(servers, (server, message) => {
            if (message === 'open') {
              expect(server.received).toEqual([]);
              server.send({ type: 'ready' });
            } else if (message === '{"type":"finish"}') {
              server.send({
                type: 'utterance',
                utterance: { _tag: 'utterance', id: 'a', final: false, text: 'hel', start: 0 },
              });
              server.send({
                type: 'utterance',
                utterance: { _tag: 'utterance', id: 'a', final: true, text: 'hello', start: 0, end: 400 },
              });
              server.send({ type: 'finished' });
            }
          }),
        ),
      );

      expect(utterances.map(({ id, final, text }) => [id, final, text])).toEqual([
        ['a', false, 'hel'],
        ['a', true, 'hello'],
      ]);
      const [server] = servers;
      expect(new URL(server.target.url).searchParams.get('model')).toBe(Model.deepgramFlux.id);
      expect(server.target.protocols).toEqual(['token']);
      const audio = new Uint8Array(FRAME.buffer);
      expect(server.received).toEqual([audio, audio, '{"type":"finish"}']);
    }),
  );

  it.effect('fails with the reason the server gives', () =>
    Effect.gen(function* () {
      const error = yield* TranscriptionModel.stream(Stream.never).pipe(
        Stream.runCollect,
        Effect.provide(
          liveLayer([], (server) =>
            server.send({
              type: 'error',
              error: { type: 'quota-exceeded', message: 'Limit reached.', retryable: false },
            }),
          ),
        ),
        Effect.flip,
      );
      expect(AiError.isAiError(error) && error.reason._tag).toBe('QuotaExhaustedError');
    }),
  );

  it.effect('fails when the socket closes before the session is finished', () =>
    Effect.gen(function* () {
      const error = yield* TranscriptionModel.stream(Stream.never).pipe(
        Stream.runCollect,
        Effect.provide(liveLayer([], (server) => server.close())),
        Effect.flip,
      );
      expect(AiError.isAiError(error) && error.reason._tag).toBe('NetworkError');
    }),
  );

  it.effect('transcribes a recording in one request', () =>
    Effect.gen(function* () {
      const requests: Request[] = [];
      const file = { data: new Uint8Array([1, 2]), mediaType: 'audio/flac' };
      const utterances = yield* TranscriptionModel.transcribe(file).pipe(
        Effect.provide(
          fileLayer(requests, () =>
            Response.json({
              utterances: [{ _tag: 'utterance', id: 'a', final: true, text: 'hi', start: 0, end: 300 }],
            }),
          ),
        ),
      );
      expect(utterances).toHaveLength(1);
      expect(new URL(requests[0].url).pathname).toBe('/v1/transcribe');
      expect(requests[0].headers.get('content-type')).toBe('audio/flac');
      expect(new Uint8Array(yield* Effect.promise(() => requests[0].arrayBuffer()))).toEqual(file.data);
    }),
  );

  it.effect('reads the error body of a refused recording', () =>
    Effect.gen(function* () {
      const error = yield* TranscriptionModel.transcribe({ data: new Uint8Array(), mediaType: 'text/plain' }).pipe(
        Effect.provide(
          fileLayer([], () =>
            Response.json(
              { error: { type: 'invalid-request', message: 'Not audio.', retryable: false } },
              { status: 400 },
            ),
          ),
        ),
        Effect.flip,
      );
      expect(AiError.isAiError(error) && error.reason._tag).toBe('InvalidRequestError');
    }),
  );

  it.effect('does not resolve a model that is not in the catalog', () =>
    Effect.gen(function* () {
      const error = yield* TranscriptionModel.transcribe({ data: new Uint8Array(), mediaType: 'audio/wav' }).pipe(
        Effect.provide(
          TranscriptionService.model(Model.claudeOpus5.id).pipe(
            Layer.provide(TranscriptionProtocolClient.layer()),
            Layer.provide(FetchHttpClient.layer),
            Layer.provide(Socket.layerWebSocketConstructorGlobal),
          ),
        ),
        Effect.flip,
      );
      expect(error._tag).toBe('AiModelNotAvailableError');
    }),
  );
});

/** Resolves Flux over an in-memory socket whose far end is `respond`, called on open and for each message. */
const liveLayer = (servers: Server[], respond: (server: Server, message: unknown) => void) =>
  TranscriptionService.model(Model.deepgramFlux.id).pipe(
    Layer.provide(
      TranscriptionProtocolClient.layer({
        socket: (path) => Effect.succeed({ url: `ws://edge.test/ai${path}`, protocols: ['token'] }),
      }),
    ),
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(
      Layer.succeed(Socket.WebSocketConstructor, (url, protocols) => {
        const events = new EventTarget();
        const server: Server = {
          target: { url, protocols },
          received: [],
          send: (message) => {
            events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
          },
          close: () => {
            events.dispatchEvent(new CloseEvent('close', { code: 1006 }));
          },
        };
        servers.push(server);
        const socket = Object.assign(events, {
          readyState: 0,
          send: (data: unknown) => {
            server.received.push(data);
            respond(server, data);
          },
          close: () => {},
        });
        queueMicrotask(() => {
          socket.readyState = 1;
          events.dispatchEvent(new Event('open'));
          queueMicrotask(() => respond(server, 'open'));
        });
        return socket;
      }),
    ),
  );

const fileLayer = (requests: Request[], respond: () => Response) =>
  TranscriptionService.model(Model.deepgramNova3.id).pipe(
    Layer.provide(TranscriptionProtocolClient.layer({ baseUrl: 'http://edge.test' })),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) =>
          Effect.sync(() => {
            const body = request.body._tag === 'Uint8Array' ? new Uint8Array(request.body.body) : undefined;
            requests.push(new Request(url, { method: request.method, headers: request.headers, body }));
            return HttpClientResponse.fromWeb(request, respond());
          }),
        ),
      ),
    ),
  );
