//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

/**
 * The provider-neutral AI protocol (spec `org.dxos.compute.ai-service`): a request and its streamed events
 * are the JSON encodings of Effect AI's `Prompt` and `Response.StreamPart`, pinned here so an Effect upgrade
 * cannot change the wire unseen.
 */

/** Path prefix of the protocol's routes, as the ai-service serves them (the EDGE gateway adds `/ai`). */
export const PATH_PREFIX = '/v1';

/** Route of {@link GenerateRequest}. */
export const GENERATE_PATH = `${PATH_PREFIX}/generate`;

/** Route that lists the models EDGE serves. */
export const MODELS_PATH = `${PATH_PREFIX}/models`;

/** Provider-specific values keyed by provider slug; opaque to everything but that provider's mapping. */
export const ProviderOptions = Schema.Record(Schema.String, Schema.NullOr(Schema.Json));
export type ProviderOptions = typeof ProviderOptions.Type;

//
// Request.
//

const PartOptions = { options: Schema.optional(ProviderOptions) };

export const TextPart = Schema.Struct({ type: Schema.Literal('text'), text: Schema.String, ...PartOptions });

export const ReasoningPart = Schema.Struct({
  type: Schema.Literal('reasoning'),
  text: Schema.String,
  ...PartOptions,
});

/** File data: a bare string is base64; the tagged forms are what JSON encoding gives a URL or a byte array. */
export const FileData = Schema.Union([
  Schema.String,
  Schema.Struct({ _tag: Schema.Literal('URL'), href: Schema.String }),
  Schema.Struct({ _tag: Schema.Literal('Uint8Array'), base64: Schema.String }),
]);

export const FilePart = Schema.Struct({
  type: Schema.Literal('file'),
  mediaType: Schema.String,
  fileName: Schema.optional(Schema.String),
  data: FileData,
  ...PartOptions,
});

export const ToolCallPart = Schema.Struct({
  type: Schema.Literal('tool-call'),
  id: Schema.String,
  name: Schema.String,
  params: Schema.Json,
  providerExecuted: Schema.optional(Schema.Boolean),
  ...PartOptions,
});

export const ToolResultPart = Schema.Struct({
  type: Schema.Literal('tool-result'),
  id: Schema.String,
  name: Schema.String,
  isFailure: Schema.Boolean,
  result: Schema.Json,
  modelOutput: Schema.optional(Schema.Array(Schema.Union([TextPart, FilePart]))),
  providerExecuted: Schema.optional(Schema.Boolean),
  ...PartOptions,
});

export const SystemMessage = Schema.Struct({ role: Schema.Literal('system'), content: Schema.String, ...PartOptions });

/** A bare string is the encoding of content that is one text part. */
export const UserMessage = Schema.Struct({
  role: Schema.Literal('user'),
  content: Schema.Union([Schema.String, Schema.Array(Schema.Union([TextPart, FilePart]))]),
  ...PartOptions,
});

export const AssistantMessage = Schema.Struct({
  role: Schema.Literal('assistant'),
  content: Schema.Union([
    Schema.String,
    Schema.Array(Schema.Union([TextPart, ReasoningPart, FilePart, ToolCallPart, ToolResultPart])),
  ]),
  ...PartOptions,
});

export const ToolMessage = Schema.Struct({
  role: Schema.Literal('tool'),
  content: Schema.Array(ToolResultPart),
  ...PartOptions,
});

export const Message = Schema.Union([SystemMessage, UserMessage, AssistantMessage, ToolMessage]);
export type Message = typeof Message.Type;

/** A JSON Schema document, as an object of JSON values. */
export const JsonSchemaObject = Schema.Record(Schema.String, Schema.Unknown);

/** A tool the caller runs: the model sees its name, description and the JSON Schema of its input. */
export const FunctionTool = Schema.Struct({
  type: Schema.Literal('function'),
  name: Schema.String,
  description: Schema.optional(Schema.String),
  parameters: JsonSchemaObject,
});

/** A tool the provider runs (web search), identified as `<provider>.<tool>` and configured by `args`. */
export const ProviderTool = Schema.Struct({
  type: Schema.Literal('provider'),
  id: Schema.String,
  name: Schema.String,
  args: Schema.optional(Schema.Json),
});

export const ToolDefinition = Schema.Union([FunctionTool, ProviderTool]);
export type ToolDefinition = typeof ToolDefinition.Type;

export const ToolChoice = Schema.Union([
  Schema.Literals(['auto', 'none', 'required']),
  Schema.Struct({ tool: Schema.String }),
  Schema.Struct({ mode: Schema.optional(Schema.Literals(['auto', 'required'])), oneOf: Schema.Array(Schema.String) }),
]);
export type ToolChoice = typeof ToolChoice.Type;

export const ResponseFormat = Schema.Union([
  Schema.Struct({ type: Schema.Literal('text') }),
  Schema.Struct({ type: Schema.Literal('json'), name: Schema.String, schema: JsonSchemaObject }),
]);
export type ResponseFormat = typeof ResponseFormat.Type;

/** The body of `POST /v1/generate`. */
export const GenerateRequest = Schema.Struct({
  /** A catalog model id (a DXN string), never a provider's back-end name. */
  model: Schema.String,
  /** A provider DXN, when the caller pins one. */
  provider: Schema.optional(Schema.String),
  prompt: Schema.Array(Message),
  tools: Schema.optional(Schema.Array(ToolDefinition)),
  toolChoice: Schema.optional(ToolChoice),
  responseFormat: Schema.optional(ResponseFormat),
  maxOutputTokens: Schema.optional(Schema.Int),
  temperature: Schema.optional(Schema.Number),
  topP: Schema.optional(Schema.Number),
  stopSequences: Schema.optional(Schema.Array(Schema.String)),
  /** Whether a model that thinks should; defaults to on. */
  thinking: Schema.optional(Schema.Boolean),
  /** Defaults to true: the answer streams as `text/event-stream`. */
  stream: Schema.optional(Schema.Boolean),
  options: Schema.optional(ProviderOptions),
});
export type GenerateRequest = typeof GenerateRequest.Type;

//
// Response.
//

const EventMetadata = { metadata: Schema.optional(ProviderOptions) };

const Id = { id: Schema.String };

export const ResponseMetadataEvent = Schema.Struct({
  type: Schema.Literal('response-metadata'),
  id: Schema.optional(Schema.String),
  modelId: Schema.optional(Schema.String),
  timestamp: Schema.optional(Schema.String),
  ...EventMetadata,
});

export const TextStartEvent = Schema.Struct({ type: Schema.Literal('text-start'), ...Id, ...EventMetadata });
export const TextDeltaEvent = Schema.Struct({
  type: Schema.Literal('text-delta'),
  ...Id,
  delta: Schema.String,
  ...EventMetadata,
});
export const TextEndEvent = Schema.Struct({ type: Schema.Literal('text-end'), ...Id, ...EventMetadata });

export const ReasoningStartEvent = Schema.Struct({ type: Schema.Literal('reasoning-start'), ...Id, ...EventMetadata });
export const ReasoningDeltaEvent = Schema.Struct({
  type: Schema.Literal('reasoning-delta'),
  ...Id,
  delta: Schema.String,
  ...EventMetadata,
});
export const ReasoningEndEvent = Schema.Struct({ type: Schema.Literal('reasoning-end'), ...Id, ...EventMetadata });

export const ToolParamsStartEvent = Schema.Struct({
  type: Schema.Literal('tool-params-start'),
  ...Id,
  name: Schema.String,
  providerExecuted: Schema.optional(Schema.Boolean),
  ...EventMetadata,
});
export const ToolParamsDeltaEvent = Schema.Struct({
  type: Schema.Literal('tool-params-delta'),
  ...Id,
  delta: Schema.String,
  ...EventMetadata,
});
export const ToolParamsEndEvent = Schema.Struct({ type: Schema.Literal('tool-params-end'), ...Id, ...EventMetadata });

export const ToolCallEvent = Schema.Struct({
  type: Schema.Literal('tool-call'),
  ...Id,
  name: Schema.String,
  params: Schema.Json,
  providerExecuted: Schema.optional(Schema.Boolean),
  ...EventMetadata,
});

/** The result of a provider-executed tool; a caller-run tool's result is never part of a response. */
export const ToolResultEvent = Schema.Struct({
  type: Schema.Literal('tool-result'),
  ...Id,
  name: Schema.String,
  isFailure: Schema.Boolean,
  result: Schema.Json,
  providerExecuted: Schema.optional(Schema.Boolean),
  ...EventMetadata,
});

export const FileEvent = Schema.Struct({
  type: Schema.Literal('file'),
  mediaType: Schema.String,
  data: Schema.String,
  ...EventMetadata,
});

export const UrlSourceEvent = Schema.Struct({
  type: Schema.Literal('source'),
  sourceType: Schema.Literal('url'),
  ...Id,
  url: Schema.String,
  title: Schema.String,
  ...EventMetadata,
});

export const DocumentSourceEvent = Schema.Struct({
  type: Schema.Literal('source'),
  sourceType: Schema.Literal('document'),
  ...Id,
  mediaType: Schema.String,
  title: Schema.String,
  fileName: Schema.optional(Schema.String),
  ...EventMetadata,
});

export const FinishReason = Schema.Literals([
  'stop',
  'length',
  'content-filter',
  'tool-calls',
  'error',
  'pause',
  'other',
  'unknown',
]);
export type FinishReason = typeof FinishReason.Type;

export const Usage = Schema.Struct({
  inputTokens: Schema.Struct({
    total: Schema.optional(Schema.Int),
    uncached: Schema.optional(Schema.Int),
    cacheRead: Schema.optional(Schema.Int),
    cacheWrite: Schema.optional(Schema.Int),
  }),
  outputTokens: Schema.Struct({
    total: Schema.optional(Schema.Int),
    text: Schema.optional(Schema.Int),
    reasoning: Schema.optional(Schema.Int),
  }),
});
export type Usage = typeof Usage.Type;

export const FinishEvent = Schema.Struct({
  type: Schema.Literal('finish'),
  reason: FinishReason,
  usage: Usage,
  ...EventMetadata,
});

export const ErrorType = Schema.Literals([
  'invalid-request',
  'authentication',
  'quota-exceeded',
  'rate-limited',
  'model-not-available',
  'context-too-long',
  'invalid-output',
  'upstream',
  'internal',
]);
export type ErrorType = typeof ErrorType.Type;

/** Every error the protocol reports: the body of a failed request, or the payload of an `error` event. */
export const ErrorBody = Schema.Struct({
  type: ErrorType,
  message: Schema.String,
  retryable: Schema.Boolean,
  /** The provider slug the error came from, when one did. */
  provider: Schema.optional(Schema.String),
  /** The upstream HTTP status, when there was one. */
  status: Schema.optional(Schema.Int),
});
export type ErrorBody = typeof ErrorBody.Type;

/** The response body of a request that failed before it streamed. */
export const ErrorResponse = Schema.Struct({ error: ErrorBody });
export type ErrorResponse = typeof ErrorResponse.Type;

export const ErrorEvent = Schema.Struct({ type: Schema.Literal('error'), error: ErrorBody, ...EventMetadata });

/** One event of a streamed response; the SSE event name is its `type`. */
export const StreamEvent = Schema.Union([
  ResponseMetadataEvent,
  TextStartEvent,
  TextDeltaEvent,
  TextEndEvent,
  ReasoningStartEvent,
  ReasoningDeltaEvent,
  ReasoningEndEvent,
  ToolParamsStartEvent,
  ToolParamsDeltaEvent,
  ToolParamsEndEvent,
  ToolCallEvent,
  ToolResultEvent,
  FileEvent,
  UrlSourceEvent,
  DocumentSourceEvent,
  FinishEvent,
  ErrorEvent,
]);
export type StreamEvent = typeof StreamEvent.Type;

/** Whole response parts, for a request that sets `stream: false`. */
export const ResponsePart = Schema.Union([
  ResponseMetadataEvent,
  Schema.Struct({ type: Schema.Literal('text'), text: Schema.String, ...EventMetadata }),
  Schema.Struct({ type: Schema.Literal('reasoning'), text: Schema.String, ...EventMetadata }),
  ToolCallEvent,
  ToolResultEvent,
  FileEvent,
  UrlSourceEvent,
  DocumentSourceEvent,
  FinishEvent,
]);
export type ResponsePart = typeof ResponsePart.Type;

/** The body of `POST /v1/generate` when the request sets `stream: false`. */
export const GenerateResponse = Schema.Struct({ parts: Schema.Array(ResponsePart) });
export type GenerateResponse = typeof GenerateResponse.Type;

//
// Models.
//

export const ModelInfo = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  developer: Schema.String,
  characteristics: Schema.optional(
    Schema.Struct({
      contextWindow: Schema.optional(Schema.Number),
      maxTokens: Schema.optional(Schema.Number),
      image: Schema.optional(Schema.Boolean),
      documents: Schema.optional(Schema.Boolean),
      tools: Schema.optional(Schema.Boolean),
      thinking: Schema.optional(Schema.Boolean),
    }),
  ),
  pricing: Schema.optional(
    Schema.Struct({
      input: Schema.Number,
      output: Schema.Number,
      cacheRead: Schema.optional(Schema.Number),
      cacheWrite: Schema.optional(Schema.Number),
    }),
  ),
});
export type ModelInfo = typeof ModelInfo.Type;

/** The body of `GET /v1/models`. */
export const ModelsResponse = Schema.Struct({ models: Schema.Array(ModelInfo) });
export type ModelsResponse = typeof ModelsResponse.Type;

//
// Errors.
//

/** HTTP status a protocol error answers with, before the response streams. */
export const errorStatus = (type: ErrorType): number => {
  switch (type) {
    case 'invalid-request':
    case 'context-too-long':
      return 400;
    case 'authentication':
      return 401;
    case 'model-not-available':
      return 404;
    case 'quota-exceeded':
    case 'rate-limited':
      return 429;
    case 'upstream':
    case 'invalid-output':
      return 502;
    case 'internal':
      return 500;
  }
};

/** Builds an {@link ErrorBody}, deriving `retryable` from its type unless given. */
export const makeError = (
  type: ErrorType,
  message: string,
  extra: Partial<Omit<ErrorBody, 'type' | 'message'>> = {},
): ErrorBody => ({
  type,
  message,
  retryable: extra.retryable ?? (type === 'rate-limited' || type === 'upstream' || type === 'invalid-output'),
  ...(extra.provider !== undefined ? { provider: extra.provider } : {}),
  ...(extra.status !== undefined ? { status: extra.status } : {}),
});

//
// Server-sent events.
//

/** One SSE message for an event: its name is the event's type. */
export const formatSseEvent = (event: StreamEvent): string =>
  `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
