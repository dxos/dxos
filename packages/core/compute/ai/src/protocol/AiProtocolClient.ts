//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as AiError from 'effect/ai/AiError';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Prompt from 'effect/ai/Prompt';
import type * as Response from 'effect/ai/Response';
import * as Tool from 'effect/ai/Tool';
import * as Effect from 'effect/Effect';
import * as Sse from 'effect/encoding/Sse';
import { identity } from 'effect/Function';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientError from 'effect/http/HttpClientError';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import type * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { DXN } from '@dxos/keys';

import * as Model from '../Model.ts';
import * as AiProtocol from './AiProtocol.ts';

const MODULE = 'AiProtocolClient';

/** What a caller fixes when it resolves a model; the rest of a request comes from each `LanguageModel` call. */
export type Config = {
  /** Origin and path the protocol's routes hang under (EDGE's `/ai`); empty when the `HttpClient` adds it. */
  readonly baseUrl?: string;
  /** Catalog model id (a DXN string). */
  readonly model: string;
  /** Provider DXN string, when the caller pins one. */
  readonly provider?: string;
  readonly thinking?: boolean;
  readonly maxOutputTokens?: number;
};

const encodePrompt = Schema.encodeEffect(Schema.toCodecJson(Prompt.Prompt));
const decodePrompt = Schema.decodeUnknownEffect(Schema.Struct({ content: Schema.Array(AiProtocol.Message) }));
const decodeErrorResponse = Schema.decodeUnknownOption(Schema.fromJsonString(AiProtocol.ErrorResponse));
const decodeGenerateResponse = Schema.decodeUnknownEffect(AiProtocol.GenerateResponse);

const toolDefinitions = (tools: ReadonlyArray<Tool.Any>): AiProtocol.ToolDefinition[] =>
  tools.map((tool) =>
    Tool.isProviderDefined(tool)
      ? { type: 'provider', id: tool.id, name: tool.name, args: tool.args }
      : {
          type: 'function',
          name: tool.name,
          description: Tool.getDescription(tool),
          parameters: Tool.getJsonSchema(tool),
        },
  );

const responseFormat = (format: LanguageModel.ProviderOptions['responseFormat']): AiProtocol.ResponseFormat =>
  format.type === 'json'
    ? { type: 'json', name: format.objectName, schema: Tool.getJsonSchemaFromSchema(format.schema) }
    : { type: 'text' };

/** Builds the protocol request for one `LanguageModel` call. */
export const makeRequest = (
  config: Config,
  options: LanguageModel.ProviderOptions,
  stream: boolean,
): Effect.Effect<AiProtocol.GenerateRequest, AiError.AiError> =>
  Effect.gen(function* () {
    const { content: prompt } = yield* encodePrompt(options.prompt).pipe(Effect.flatMap(decodePrompt));
    const request: AiProtocol.GenerateRequest = {
      model: config.model,
      ...(config.provider !== undefined ? { provider: config.provider } : {}),
      prompt: signsToolCalls(config.model) ? signFirstCalls(prompt) : prompt,
      ...(options.tools.length > 0 ? { tools: toolDefinitions(options.tools) } : {}),
      toolChoice: options.toolChoice,
      responseFormat: responseFormat(options.responseFormat),
      ...(config.thinking !== undefined ? { thinking: config.thinking } : {}),
      ...(config.maxOutputTokens !== undefined ? { maxOutputTokens: config.maxOutputTokens } : {}),
      stream,
    };
    // Validates the request against the wire schema before it leaves, so a malformed tool schema fails here.
    return yield* Schema.decodeUnknownEffect(AiProtocol.GenerateRequest)(request);
  }).pipe(
    Effect.mapError((cause) =>
      AiError.isAiError(cause)
        ? cause
        : AiError.make({
            module: MODULE,
            method: 'makeRequest',
            reason: new AiError.InvalidUserInputError({ description: String(cause) }),
          }),
    ),
  );

/** Maps a protocol error onto the semantic `AiError` reason a caller branches on. */
export const toAiError = (method: string, error: AiProtocol.ErrorBody, model?: string): AiError.AiError => {
  const description = error.provider ? `${error.provider}: ${error.message}` : error.message;
  const reason: AiError.AiErrorReason = (() => {
    switch (error.type) {
      case 'invalid-request':
      case 'context-too-long':
        return new AiError.InvalidRequestError({ description });
      case 'model-not-available':
        // Phrased like `AiModelNotAvailableError` so the chat recognizes it after it is stringified.
        return new AiError.InvalidRequestError({ description: `AI Model not available: ${model ?? description}` });
      case 'authentication':
        return new AiError.AuthenticationError({ kind: 'InvalidKey', description });
      case 'quota-exceeded':
        return new AiError.QuotaExhaustedError({});
      case 'rate-limited':
        return new AiError.RateLimitError({});
      case 'invalid-output':
        return new AiError.InvalidOutputError({ description });
      case 'upstream':
        return new AiError.InternalProviderError({ description });
      case 'internal':
        return new AiError.UnknownError({ description });
    }
  })();
  return AiError.make({ module: MODULE, method, reason });
};

const transportError = (
  method: string,
  cause: unknown,
  description = cause instanceof Error ? cause.message : String(cause),
): AiError.AiError =>
  AiError.make({
    module: MODULE,
    method,
    reason: new AiError.NetworkError({
      reason: 'TransportError',
      method: 'POST',
      url: AiProtocol.GENERATE_PATH,
      description,
      cause,
    }),
  });

/**
 * A status the HTTP client itself rejected (the EDGE client turns 401/403/429 into errors) keeps its meaning: the
 * protocol body decides when the server sent one, and the status only when it did not.
 */
const fromHttpClientError = (
  method: string,
  error: HttpClientError.HttpClientError,
  model?: string,
): Effect.Effect<never, AiError.AiError> =>
  Effect.gen(function* () {
    if (error.reason._tag !== 'StatusCodeError') {
      return yield* Effect.fail(transportError(method, error));
    }
    const response = error.reason.response;
    const body = yield* response.text.pipe(Effect.orElseSucceed(() => ''));
    const decoded = decodeErrorResponse(body);
    if (decoded._tag === 'Some') {
      return yield* Effect.fail(toAiError(method, decoded.value.error, model));
    }
    const message = error.reason.cause instanceof Error ? error.reason.cause.message : `HTTP ${response.status}`;
    if (response.status === 429) {
      return yield* Effect.fail(toAiError(method, AiProtocol.makeError('quota-exceeded', message)));
    }
    if (response.status === 401 || response.status === 403) {
      return yield* Effect.fail(toAiError(method, AiProtocol.makeError('authentication', message)));
    }
    return yield* Effect.fail(transportError(method, error));
  });

const send = (
  method: string,
  config: Config,
  request: AiProtocol.GenerateRequest,
): Effect.Effect<HttpClientResponse.HttpClientResponse, AiError.AiError, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const httpClient = yield* HttpClient.HttpClient;
    const httpRequest = HttpClientRequest.post(`${config.baseUrl ?? ''}${AiProtocol.GENERATE_PATH}`).pipe(
      HttpClientRequest.setHeader('accept', request.stream ? 'text/event-stream' : 'application/json'),
      HttpClientRequest.bodyJsonUnsafe(request),
    );
    const response = yield* httpClient
      .execute(httpRequest)
      .pipe(Effect.catch((error) => fromHttpClientError(method, error, config.model)));
    if (response.status >= 200 && response.status < 300) {
      return response;
    }
    const body = yield* response.text.pipe(Effect.orElseSucceed(() => ''));
    const error = decodeErrorResponse(body);
    return yield* Effect.fail(
      error._tag === 'Some'
        ? toAiError(method, error.value.error, config.model)
        : toAiError(
            method,
            AiProtocol.makeError(
              response.status === 404 ? 'model-not-available' : 'upstream',
              body || `HTTP ${response.status}`,
              {
                status: response.status,
              },
            ),
            config.model,
          ),
    );
  });

/**
 * Turns a protocol event into Effect AI's encoded stream part. The protocol's events are those parts, so this
 * only peels off `error`, which ends the stream as a typed failure instead of passing on as a part.
 */
const toStreamPart = (
  method: string,
  event: AiProtocol.StreamEvent,
): Effect.Effect<Response.StreamPartEncoded, AiError.AiError> =>
  event.type === 'error' ? Effect.fail(toAiError(method, event.error)) : Effect.succeed(event);

/** Whether the model signs its tool calls, and rejects a call replayed without its signature. */
const signsToolCalls = (model: string): boolean => {
  const id = DXN.tryMake(model);
  return id !== undefined && Model.developer(id) === 'com.google';
};

/** What Google documents for a call it has no signature for (Vertex AI, "Thought signatures"). */
const UNSIGNED_CALL = { thoughtSignature: 'skip_thought_signature_validator' };

const isJsonObject = Schema.is(Schema.Record(Schema.String, Schema.Json));

/** What a part carries for Google; empty when it carries nothing. */
const googleOptions = (options: AiProtocol.ProviderOptions | undefined): Readonly<Record<string, Schema.Json>> =>
  isJsonObject(options?.google) ? options.google : {};

/**
 * Marks the first tool call of each assistant message that has no signature. Gemini refuses the whole conversation
 * over one, and it can lack one: Gemini sometimes sends none, and another model wrote the call before a switch.
 */
const signFirstCalls = (prompt: AiProtocol.GenerateRequest['prompt']): AiProtocol.GenerateRequest['prompt'] =>
  prompt.map((message) => {
    if (message.role !== 'assistant' || typeof message.content === 'string') {
      return message;
    }
    const first = message.content.find((part) => part.type === 'tool-call');
    if (first === undefined || googleOptions(first.options).thoughtSignature) {
      return message;
    }
    return {
      ...message,
      content: message.content.map((part) =>
        part === first
          ? { ...part, options: { ...part.options, google: { ...googleOptions(part.options), ...UNSIGNED_CALL } } }
          : part,
      ),
    };
  });

/**
 * Copies the metadata of each `tool-call` onto the call's `tool-params-start`, the part {@link AiParser} builds the
 * stored call from. The parts of open calls are held until every one of them is complete, so it is only for a model
 * that sends its arguments whole ({@link signsToolCalls}): one that streams them would lose its partial calls.
 *
 * A stream that ends early releases what is complete, without its open calls: stored unsigned, one of those would
 * have the model reject every later request of the conversation.
 */
const signToolCallStarts = <E, R>(
  stream: Stream.Stream<Response.StreamPartEncoded, E, R>,
): Stream.Stream<Response.StreamPartEncoded, E, R> =>
  Stream.suspend(() => {
    let held: readonly Response.StreamPartEncoded[] = [];
    const next = (part: Response.StreamPartEncoded): readonly Response.StreamPartEncoded[] => {
      if (held.length === 0 && part.type !== 'tool-params-start') {
        return [part];
      }
      held = [...held, part];
      return part.type === 'finish' || openCalls(held).size === 0 ? release(held) : [];
    };
    const release = (parts: readonly Response.StreamPartEncoded[]): readonly Response.StreamPartEncoded[] => {
      held = [];
      return signStarts(parts);
    };
    const completed = Stream.suspend(() => {
      const open = openCalls(held);
      return Stream.fromIterable(release(held.filter((part) => !('id' in part && open.has(part.id)))));
    });
    return stream.pipe(
      Stream.map(next),
      Stream.flattenIterable,
      Stream.catchCause((cause) => Stream.concat(completed, Stream.failCause(cause))),
      Stream.concat(completed),
    );
  });

/** The ids of the tool calls whose `tool-call` has not arrived. */
const openCalls = (parts: readonly Response.StreamPartEncoded[]): ReadonlySet<unknown> => {
  const open = new Set<unknown>();
  for (const part of parts) {
    if (part.type === 'tool-params-start') {
      open.add(part.id);
    } else if (part.type === 'tool-call') {
      open.delete(part.id);
    }
  }
  return open;
};

const signStarts = (parts: readonly Response.StreamPartEncoded[]): readonly Response.StreamPartEncoded[] => {
  const calls = new Map(parts.flatMap((part) => (part.type === 'tool-call' ? [[part.id, part]] : [])));
  return parts.map((part) => {
    if (part.type !== 'tool-params-start') {
      return part;
    }
    const metadata = calls.get(part.id)?.metadata;
    return metadata ? { ...part, metadata } : part;
  });
};

/** A `LanguageModel` that speaks the AI protocol to the `HttpClient` in context, rooted at the protocol's base. */
export const make = (config: Config): Effect.Effect<LanguageModel.LanguageModel, never, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const httpClient = yield* HttpClient.HttpClient;
    const provide = Effect.provideService(HttpClient.HttpClient, httpClient);
    return yield* LanguageModel.make({
      generateText: (options) =>
        Effect.gen(function* () {
          const request = yield* makeRequest(config, options, false);
          const response = yield* send('generateText', config, request).pipe(provide);
          const body = yield* response.json.pipe(Effect.mapError((error) => transportError('generateText', error)));
          const decoded = yield* decodeGenerateResponse(body).pipe(
            Effect.mapError((error) =>
              AiError.make({
                module: MODULE,
                method: 'generateText',
                reason: new AiError.InvalidResponseError({ description: error.message }),
              }),
            ),
          );
          return [...decoded.parts];
        }),
      streamText: (options) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const request = yield* makeRequest(config, options, true);
            const response = yield* send('streamText', config, request).pipe(provide);
            // A body that closes before `finish` is a cut-off answer, which must not read as a completed one.
            let finished = false;
            return response.stream.pipe(
              Stream.decodeText,
              Stream.pipeThroughChannel(Sse.decodeDataSchema(AiProtocol.StreamEvent)),
              Stream.mapError((error) =>
                Schema.isSchemaError(error)
                  ? AiError.make({
                      module: MODULE,
                      method: 'streamText',
                      reason: new AiError.InvalidResponseError({ description: error.message }),
                    })
                  : transportError('streamText', error, 'The connection closed before the answer was complete.'),
              ),
              Stream.tap((event) =>
                Effect.sync(() => {
                  finished ||= event.data.type === 'finish';
                }),
              ),
              Stream.mapEffect((event) => toStreamPart('streamText', event.data)),
              signsToolCalls(config.model) ? signToolCallStarts : identity,
              Stream.concat(
                Stream.suspend(() =>
                  finished
                    ? Stream.empty
                    : Stream.fail(
                        AiError.make({
                          module: MODULE,
                          method: 'streamText',
                          reason: new AiError.InvalidResponseError({
                            description: 'The stream ended before its finish event.',
                          }),
                        }),
                      ),
                ),
              ),
            );
          }),
        ),
    });
  });

/** {@link make} as a layer. */
export const layer = (config: Config): Layer.Layer<LanguageModel.LanguageModel, never, HttpClient.HttpClient> =>
  Layer.effect(LanguageModel.LanguageModel, make(config));
