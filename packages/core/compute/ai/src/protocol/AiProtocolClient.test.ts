//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as LanguageModel from 'effect/ai/LanguageModel';
import type * as Prompt from 'effect/ai/Prompt';
import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { Obj } from '@dxos/echo';
import { type ContentBlock, Message } from '@dxos/types';

import * as AiParser from '../AiParser.ts';
import * as AiPreprocessor from '../AiPreprocessor.ts';
import { withoutToolCallParsing } from '../util/tool-call-parsing.ts';
import * as AiProtocol from './AiProtocol.ts';
import * as AiProtocolClient from './AiProtocolClient.ts';

const MODEL = 'dxn:com.anthropic.model.claude-sonnet-5.default';
const GEMINI = 'dxn:com.google.model.gemini-4-neon.default';

const EPOCH = new Date(0).toISOString();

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

  // Gemini rejects a conversation whose call lost its signature.
  it.effect(
    'sends the signature a tool call was stored with before the protocol, and the marker for a call without one',
    () =>
      Effect.gen(function* () {
        const recorded: Recorded[] = [];
        const signature = { google: { thoughtSignature: 'sig-1' } };
        const stored = [
          { toolCallId: 'signed', providerMetadata: signature },
          { toolCallId: 'other-model' },
          {
            toolCallId: 'before-the-protocol',
            providerMetadata: { chatCompletions: { extra_content: { google: { thought_signature: 'sig-0' } } } },
          },
        ];
        const history = stored.flatMap((call) => [
          Obj.make(Message.Message, {
            created: EPOCH,
            sender: { role: 'assistant' },
            blocks: [{ _tag: 'toolCall', name: 'look', input: '{"a":1}', providerExecuted: false, ...call }],
          }),
          Obj.make(Message.Message, {
            created: EPOCH,
            sender: { role: 'tool' },
            blocks: [
              {
                _tag: 'toolResult',
                toolCallId: call.toolCallId,
                name: 'look',
                result: '"ok"',
                providerExecuted: false,
              },
            ],
          }),
        ]);
        yield* streamBlocks(yield* AiPreprocessor.preprocessPrompt(history)).pipe(
          Effect.provide(
            lookLayer(
              recorded,
              () => sse([{ type: 'finish', reason: 'stop', usage: { inputTokens: {}, outputTokens: {} } }]),
              GEMINI,
            ),
          ),
        );
        const { prompt } = Schema.decodeUnknownSync(AiProtocol.GenerateRequest)(recorded[0].body);
        const signatures = prompt.flatMap(({ content }) =>
          typeof content === 'string'
            ? []
            : content.flatMap((part) => (part.type === 'tool-call' ? [[part.id, part.options?.google]] : [])),
        );
        expect(signatures).toEqual([
          ['signed', signature.google],
          ['other-model', { thoughtSignature: 'skip_thought_signature_validator' }],
          ['before-the-protocol', { thoughtSignature: 'sig-0' }],
        ]);
      }),
  );

  it.effect('sends the signature of a Gemini tool call back with the next request', () =>
    Effect.gen(function* () {
      const recorded: Recorded[] = [];
      const signature = { google: { thoughtSignature: 'sig-1' } };
      const calls = yield* Effect.gen(function* () {
        const blocks = yield* streamBlocks('hello');
        const calls = blocks.filter((block) => block._tag === 'toolCall');
        const results = calls.map(({ toolCallId, name }) => ({
          _tag: 'toolResult' as const,
          toolCallId,
          name,
          result: '"ok"',
          providerExecuted: false,
        }));
        yield* streamBlocks(
          yield* AiPreprocessor.preprocessPrompt([
            Obj.make(Message.Message, { created: EPOCH, sender: { role: 'assistant' }, blocks: calls }),
            Obj.make(Message.Message, { created: EPOCH, sender: { role: 'tool' }, blocks: results }),
          ]),
        );
        return calls;
      }).pipe(
        Effect.provide(
          lookLayer(
            recorded,
            () =>
              sse([
                // Parallel calls: Gemini signs the first only, and EDGE closes both at the end of the stream.
                { type: 'tool-params-start', id: 'call_1', name: 'look' },
                { type: 'tool-params-delta', id: 'call_1', delta: '{"a":1}' },
                { type: 'tool-params-start', id: 'call_2', name: 'look' },
                { type: 'tool-params-delta', id: 'call_2', delta: '{"a":2}' },
                { type: 'tool-params-end', id: 'call_1' },
                { type: 'tool-call', id: 'call_1', name: 'look', params: { a: 1 }, metadata: signature },
                { type: 'tool-params-end', id: 'call_2' },
                { type: 'tool-call', id: 'call_2', name: 'look', params: { a: 2 } },
                { type: 'finish', reason: 'tool-calls', usage: { inputTokens: {}, outputTokens: {} } },
              ]),
            GEMINI,
          ),
        ),
      );
      expect(calls.map(({ toolCallId, input, providerMetadata }) => [toolCallId, input, providerMetadata])).toEqual([
        ['call_1', '{"a":1}', signature],
        ['call_2', '{"a":2}', undefined],
      ]);

      // The request Gemini rejects without it: EDGE reads the signature from the options of the call.
      expect(recorded).toHaveLength(2);
      const { prompt } = Schema.decodeUnknownSync(AiProtocol.GenerateRequest)(recorded[1].body);
      const sent = prompt.flatMap(({ content }) =>
        typeof content === 'string'
          ? []
          : content.flatMap((part) => (part.type === 'tool-call' ? [[part.id, part.options]] : [])),
      );
      expect(sent).toEqual([
        ['call_1', signature],
        ['call_2', {}],
      ]);
    }),
  );

  it.effect('marks a call without a signature for Gemini, once per step, and leaves other models alone', () =>
    Effect.gen(function* () {
      const call = (toolCallId: string, providerMetadata?: ContentBlock.ToolCall['providerMetadata']) => ({
        _tag: 'toolCall' as const,
        toolCallId,
        name: 'look',
        input: '{}',
        providerExecuted: false,
        ...(providerMetadata ? { providerMetadata } : {}),
      });
      const signature = { google: { thoughtSignature: 'sig-1' } };
      const prompt = yield* AiPreprocessor.preprocessPrompt(
        [
          [call('call_1'), call('call_2')],
          [call('call_3', signature), call('call_4')],
          [call('call_5', { google: { other: 'kept' } })],
        ].flatMap((calls) => [
          Obj.make(Message.Message, { created: EPOCH, sender: { role: 'assistant' }, blocks: calls }),
          Obj.make(Message.Message, {
            created: EPOCH,
            sender: { role: 'tool' },
            blocks: calls.map(({ toolCallId, name }) => ({
              _tag: 'toolResult' as const,
              toolCallId,
              name,
              result: '"ok"',
              providerExecuted: false,
            })),
          }),
        ]),
      );
      const sentTo = (model?: string) =>
        Effect.gen(function* () {
          const recorded: Recorded[] = [];
          yield* streamBlocks(prompt).pipe(
            Effect.provide(
              lookLayer(
                recorded,
                () => sse([{ type: 'finish', reason: 'stop', usage: { inputTokens: {}, outputTokens: {} } }]),
                model,
              ),
            ),
          );
          return Schema.decodeUnknownSync(AiProtocol.GenerateRequest)(recorded[0].body).prompt.flatMap(({ content }) =>
            typeof content === 'string'
              ? []
              : content.flatMap((part) => (part.type === 'tool-call' ? [part.options?.google] : [])),
          );
        });
      const unsigned = { thoughtSignature: 'skip_thought_signature_validator' };
      expect(yield* sentTo(GEMINI)).toEqual([
        unsigned,
        undefined,
        signature.google,
        undefined,
        { other: 'kept', ...unsigned },
      ]);
      expect(yield* sentTo()).toEqual([undefined, undefined, signature.google, undefined, { other: 'kept' }]);
    }),
  );

  it.effect('keeps text and the order of parts around a signed tool call', () =>
    Effect.gen(function* () {
      const signature = { google: { thoughtSignature: 'sig-1' } };
      const blocks = yield* streamBlocks('hello').pipe(
        Effect.provide(
          lookLayer(
            [],
            () =>
              sse([
                { type: 'text-start', id: '0' },
                { type: 'text-delta', id: '0', delta: 'Looking.' },
                { type: 'text-end', id: '0' },
                { type: 'tool-params-start', id: 'call_1', name: 'look' },
                { type: 'tool-params-delta', id: 'call_1', delta: '{"a":1}' },
                { type: 'tool-params-end', id: 'call_1' },
                { type: 'tool-call', id: 'call_1', name: 'look', params: { a: 1 }, metadata: signature },
                { type: 'finish', reason: 'tool-calls', usage: { inputTokens: {}, outputTokens: {} } },
              ]),
            GEMINI,
          ),
        ),
      );
      expect(
        blocks.flatMap((block): unknown[] =>
          block._tag === 'text' ? [block.text] : block._tag === 'toolCall' ? [block.providerMetadata] : [],
        ),
      ).toEqual(['Looking.', signature]);
    }),
  );

  for (const { name, end, reason } of [
    { name: 'cut off', end: [], reason: 'InvalidResponseError' },
    {
      name: 'failed',
      end: [{ type: 'error', error: AiProtocol.makeError('rate-limited', 'slow down') }],
      reason: 'RateLimitError',
    },
  ] satisfies { name: string; end: AiProtocol.StreamEvent[]; reason: string }[]) {
    it.effect(`keeps the completed parts of a Gemini stream ${name} inside a tool call`, () =>
      Effect.gen(function* () {
        const signature = { google: { thoughtSignature: 'sig-1' } };
        const parts: { type: string; id?: string; metadata?: unknown }[] = [];
        const error = yield* Effect.gen(function* () {
          const model = yield* LanguageModel.LanguageModel;
          yield* model
            .streamText({ prompt: 'hello', ...STREAM_OPTIONS })
            .pipe(Stream.runForEach((part) => Effect.sync(() => parts.push(part))));
        }).pipe(
          Effect.provide(
            lookLayer(
              [],
              () =>
                sse([
                  { type: 'tool-params-start', id: 'call_1', name: 'look' },
                  { type: 'tool-params-delta', id: 'call_1', delta: '{"a":1}' },
                  { type: 'tool-params-start', id: 'call_2', name: 'look' },
                  { type: 'tool-params-end', id: 'call_1' },
                  { type: 'tool-call', id: 'call_1', name: 'look', params: { a: 1 }, metadata: signature },
                  { type: 'tool-params-delta', id: 'call_2', delta: '{"a":' },
                  ...end,
                ]),
              GEMINI,
            ),
          ),
          Effect.flip,
        );
        expect(reasonOf(error)).toBe(reason);
        // The open call is left out: it has no signature to be sent back with.
        expect(parts.map(({ type, id }) => [type, id])).toEqual([
          ['tool-params-start', 'call_1'],
          ['tool-params-delta', 'call_1'],
          ['tool-params-end', 'call_1'],
          ['tool-call', 'call_1'],
        ]);
        expect(parts[0].metadata).toEqual(signature);
      }),
    );
  }

  it.effect('streams the arguments of a model that does not sign its calls as they arrive', () =>
    Effect.gen(function* () {
      // The body never closes, so the parts arrive only if they are not held until the call is complete.
      const open = () =>
        new Response(
          new ReadableStream({
            start: (controller) => {
              const events: AiProtocol.StreamEvent[] = [
                { type: 'tool-params-start', id: 'call_1', name: 'look' },
                { type: 'tool-params-delta', id: 'call_1', delta: '{"a":' },
              ];
              controller.enqueue(new TextEncoder().encode(events.map(AiProtocol.formatSseEvent).join('')));
            },
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        );
      const parts = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.streamText({ prompt: 'hello', ...STREAM_OPTIONS }).pipe(Stream.take(2), Stream.runCollect);
      }).pipe(Effect.provide(lookLayer([], open)));
      expect(Array.from(parts).map((part) => part.type)).toEqual(['tool-params-start', 'tool-params-delta']);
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

  it.effect('says that the connection closed when the body of a stream fails', () =>
    Effect.gen(function* () {
      const dropped = () =>
        new Response(
          new ReadableStream({
            pull: (controller) => controller.error(new TypeError('Load failed')),
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        );
      const error = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.streamText({ prompt: 'hello' }).pipe(Stream.runDrain);
      }).pipe(Effect.provide(modelLayer([], dropped)), Effect.flip);
      expect(reasonOf(error)).toBe('NetworkError');
      expect(String(error)).toContain('The connection closed before the answer was complete.');
    }),
  );

  it.effect('ignores the comments that keep a silent stream open', () =>
    Effect.gen(function* () {
      const events: AiProtocol.StreamEvent[] = [
        { type: 'text-start', id: '0' },
        { type: 'text-delta', id: '0', delta: 'hi' },
        { type: 'text-end', id: '0' },
        { type: 'finish', reason: 'stop', usage: { inputTokens: { total: 1 }, outputTokens: { total: 1 } } },
      ];
      const parts = yield* Effect.gen(function* () {
        const model = yield* LanguageModel.LanguageModel;
        return yield* model.streamText({ prompt: 'hello' }).pipe(Stream.runCollect);
      }).pipe(
        Effect.provide(
          modelLayer(
            [],
            () =>
              new Response(events.map((event) => `: keepalive\n\n${AiProtocol.formatSseEvent(event)}`).join(''), {
                status: 200,
                headers: { 'content-type': 'text/event-stream' },
              }),
          ),
        ),
      );
      expect(Array.from(parts).map((part) => part.type)).toEqual(['text-start', 'text-delta', 'text-end', 'finish']);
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

const modelLayer = (recorded: Recorded[], respond: () => Response, model = MODEL) =>
  AiProtocolClient.layer({ baseUrl: 'http://edge.test/ai', model, thinking: false }).pipe(
    Layer.provide(cannedClient(recorded, respond)),
  );

const LookToolkit = Toolkit.make(
  Tool.make('look', { parameters: Schema.Struct({ a: Schema.Number }), success: Schema.String }),
);

/** The options `AiRequest` streams a turn with. */
const STREAM_OPTIONS = {
  toolkit: LookToolkit,
  disableToolCallResolution: true,
  toolCallValidation: 'deferred',
} as const;

/** Streams a turn into the blocks a conversation stores, as `AiRequest` does. */
const streamBlocks = Effect.fnUntraced(function* (prompt: Prompt.RawInput) {
  const model = yield* LanguageModel.LanguageModel;
  const blocks = yield* model
    .streamText({ prompt, ...STREAM_OPTIONS })
    .pipe(withoutToolCallParsing, AiParser.parseResponse(), Stream.runCollect);
  return Array.from(blocks);
});

const lookLayer = (recorded: Recorded[], respond: () => Response, model?: string) =>
  Layer.merge(LookToolkit.toLayer({ look: () => Effect.succeed('ok') }), modelLayer(recorded, respond, model));

/** Rejects every non-2xx status, as the EDGE HTTP client does for 401, 403 and 429. */
const statusFilteringClient = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(HttpClient.HttpClient, HttpClient.filterStatusOk),
);

const reasonOf = (error: unknown) => (AiError.isAiError(error) ? error.reason._tag : undefined);
