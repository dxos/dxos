//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as AiProtocol from './AiProtocol.ts';
import * as AiProtocolClient from './AiProtocolClient.ts';

const MODEL = 'dxn:com.anthropic.model.claude-sonnet-5.default';

type Recorded = { url: string; body: unknown };

describe('AiProtocolClient', () => {
  it.effect('encodes the prompt, tools and model into a protocol request', () =>
    Effect.gen(function* () {
      const recorded: Recorded[] = [];
      const GetWeather = Tool.make('get_weather', {
        description: 'Weather for a city',
        parameters: Schema.Struct({ city: Schema.String }),
        success: Schema.String,
      });
      const toolkit = Toolkit.make(GetWeather);
      yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        yield* model.generateText({ prompt: 'weather in Paris?', toolkit, disableToolCallResolution: true });
      }).pipe(
        Effect.provide(
          Layer.merge(
            modelLayer(recorded, () => Response.json({ parts: [{ type: 'text', text: 'sunny' }] })),
            toolkit.toLayer({ get_weather: () => Effect.succeed('sunny') }),
          ),
        ),
      );

      expect(recorded).toHaveLength(1);
      expect(recorded[0].url).toBe(`http://edge.test/ai${AiProtocol.GENERATE_PATH}`);
      const request = Schema.decodeUnknownSync(AiProtocol.GenerateRequest)(recorded[0].body);
      expect(request.model).toBe(MODEL);
      expect(request.stream).toBe(false);
      expect(request.thinking).toBe(false);
      expect(request.prompt).toEqual([{ role: 'user', content: 'weather in Paris?', options: {} }]);
      expect(request.tools).toEqual([
        expect.objectContaining({ type: 'function', name: 'get_weather', description: 'Weather for a city' }),
      ]);
    }),
  );

  it.effect('decodes a JSON response into parts', () =>
    Effect.gen(function* () {
      const response = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.generateText({ prompt: 'hello' });
      }).pipe(
        Effect.provide(
          modelLayer([], () =>
            Response.json({
              parts: [
                { type: 'text', text: 'hi there' },
                {
                  type: 'finish',
                  reason: 'stop',
                  usage: { inputTokens: { total: 3 }, outputTokens: { total: 2 } },
                },
              ],
            }),
          ),
        ),
      );
      expect(response.text).toBe('hi there');
      expect(response.finishReason).toBe('stop');
    }),
  );

  it.effect('streams SSE events as stream parts', () =>
    Effect.gen(function* () {
      const recorded: Recorded[] = [];
      const parts = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.streamText({ prompt: 'hello' }).pipe(Stream.runCollect);
      }).pipe(
        Effect.provide(
          modelLayer(recorded, () =>
            sse([
              { type: 'text-start', id: '0' },
              { type: 'text-delta', id: '0', delta: 'hel' },
              { type: 'text-delta', id: '0', delta: 'lo' },
              { type: 'text-end', id: '0' },
              { type: 'finish', reason: 'stop', usage: { inputTokens: { total: 1 }, outputTokens: { total: 2 } } },
            ]),
          ),
        ),
      );
      const text = Array.from(parts)
        .flatMap((part) => (part.type === 'text-delta' ? [part.delta] : []))
        .join('');
      expect(text).toBe('hello');
      expect(Schema.decodeUnknownSync(AiProtocol.GenerateRequest)(recorded[0].body).stream).toBe(true);
    }),
  );

  it.effect('fails the stream with the typed reason of an error event', () =>
    Effect.gen(function* () {
      const error = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.streamText({ prompt: 'hello' }).pipe(Stream.runDrain);
      }).pipe(
        Effect.provide(
          modelLayer([], () =>
            sse([
              { type: 'text-start', id: '0' },
              { type: 'error', error: AiProtocol.makeError('rate-limited', 'slow down') },
            ]),
          ),
        ),
        Effect.flip,
      );
      expect(reasonOf(error)).toBe('RateLimitError');
    }),
  );

  it.effect('maps an error response status onto its reason', () =>
    Effect.gen(function* () {
      const error = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.generateText({ prompt: 'hello' });
      }).pipe(
        Effect.provide(
          modelLayer([], () =>
            Response.json(
              { error: AiProtocol.makeError('quota-exceeded', 'out of credits') },
              { status: AiProtocol.errorStatus('quota-exceeded') },
            ),
          ),
        ),
        Effect.flip,
      );
      expect(reasonOf(error)).toBe('QuotaExhaustedError');
    }),
  );

  it.effect('fails a stream that ends before its finish event', () =>
    Effect.gen(function* () {
      const error = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.streamText({ prompt: 'hello' }).pipe(Stream.runDrain);
      }).pipe(
        Effect.provide(
          modelLayer([], () =>
            sse([
              { type: 'text-start', id: '0' },
              { type: 'text-delta', id: '0', delta: 'hel' },
            ]),
          ),
        ),
        Effect.flip,
      );
      expect(reasonOf(error)).toBe('InvalidResponseError');
    }),
  );

  it.effect('reads the protocol body of a status the HTTP client rejected', () =>
    Effect.gen(function* () {
      const error = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.generateText({ prompt: 'hello' });
      }).pipe(
        Effect.provide(
          AiProtocolClient.layer({ baseUrl: 'http://edge.test/ai', model: MODEL, thinking: false }).pipe(
            Layer.provide(statusFilteringClient),
            Layer.provide(
              cannedClient([], () =>
                Response.json(
                  { error: AiProtocol.makeError('rate-limited', 'slow down') },
                  { status: AiProtocol.errorStatus('rate-limited') },
                ),
              ),
            ),
          ),
        ),
        Effect.flip,
      );
      expect(reasonOf(error)).toBe('RateLimitError');
    }),
  );

  it.effect('treats a 404 without a protocol body as an unavailable model', () =>
    Effect.gen(function* () {
      const error = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.generateText({ prompt: 'hello' });
      }).pipe(Effect.provide(modelLayer([], () => new Response('not found', { status: 404 }))), Effect.flip);
      expect(reasonOf(error)).toBe('InvalidRequestError');
      expect(String(error)).toContain(`AI Model not available: ${MODEL}`);
    }),
  );
});

/** An `HttpClient` that answers every request with one canned response and records what it was sent. */
const cannedClient = (recorded: Recorded[], respond: () => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.sync(() => {
        const body =
          request.body._tag === 'Uint8Array' ? JSON.parse(new TextDecoder().decode(request.body.body)) : undefined;
        recorded.push({ url: url.toString(), body });
        return HttpClientResponse.fromWeb(request, respond());
      }),
    ),
  );

const sse = (events: AiProtocol.StreamEvent[]) =>
  new Response(events.map(AiProtocol.formatSseEvent).join(''), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });

const modelLayer = (recorded: Recorded[], respond: () => Response) =>
  AiProtocolClient.layer({ baseUrl: 'http://edge.test/ai', model: MODEL, thinking: false }).pipe(
    Layer.provide(cannedClient(recorded, respond)),
  );

/** Rejects every non-2xx status, as the EDGE HTTP client does for 401, 403 and 429. */
const statusFilteringClient = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(HttpClient.HttpClient, HttpClient.filterStatusOk),
);

const reasonOf = (error: unknown) => (AiError.isAiError(error) ? error.reason._tag : undefined);
