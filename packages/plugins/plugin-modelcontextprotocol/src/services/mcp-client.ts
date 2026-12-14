//
// Copyright 2026 DXOS.org
//

import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import type * as Schema from 'effect/Schema';

import { RequestError, type Transport, isRecord, send, stringOf } from './transport.ts';

/** The protocol revision this client speaks; a server answers with the one it chose. */
export const PROTOCOL_VERSION = '2025-06-18';

const CLIENT_INFO = { name: 'dxos-composer', version: '0.1.0' };

/** A tool as a server lists it; its description and schema are the server's words, not ours. */
export type Tool = {
  readonly name: string;
  readonly description?: string;
  readonly parameters: readonly string[];
  readonly required: readonly string[];
};

/** An open MCP session over streamable HTTP: one JSON-RPC request per POST. */
export interface Session {
  readonly request: (
    method: string,
    params?: Readonly<Record<string, unknown>>,
  ) => Effect.Effect<unknown, RequestError>;
  /** Ends the session on the server, where the server keeps one. */
  readonly close: Effect.Effect<void>;
}

/** The JSON-RPC messages of an answer, which is a JSON body or an SSE stream of `data:` lines. */
export const readMessages = (contentType: string, body: string): unknown[] => {
  if (body.trim() === '') {
    return [];
  }
  if (/text\/event-stream/i.test(contentType)) {
    // Each event's `data:` lines join into one message.
    return body
      .split(/\r?\n\r?\n/)
      .map((event) =>
        event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n'),
      )
      .filter((data) => data !== '')
      .flatMap((data) => {
        try {
          const message: unknown = JSON.parse(data);
          return [message];
        } catch {
          return [];
        }
      });
  }
  const parsed: unknown = JSON.parse(body);
  return Array.isArray(parsed) ? parsed : [parsed];
};

/**
 * Opens a session: `initialize`, then `notifications/initialized`, which a server needs before it answers
 * `tools/list`. The session id the server returns, if any, goes on every later request.
 */
export const open = (options: {
  readonly url: string;
  readonly transport: Transport;
  readonly timeout: Duration.Input;
}): Effect.Effect<Session, RequestError> =>
  Effect.gen(function* () {
    const target = new URL(options.url);
    let nextId = 1;
    let sessionId: string | undefined;
    let protocolVersion: string | undefined;

    const headers = () => ({
      'content-type': 'application/json',
      'accept': 'application/json, text/event-stream',
      ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
      ...(protocolVersion ? { 'mcp-protocol-version': protocolVersion } : {}),
    });

    const post = (message: Readonly<Record<string, unknown>>) =>
      Effect.gen(function* () {
        const response = yield* send(
          options.transport,
          target,
          { method: 'POST', headers: headers(), body: JSON.stringify(message) },
          options.timeout,
        );
        const body = yield* Effect.tryPromise({
          try: () => response.text(),
          catch: (cause) => new RequestError({ message: `Unreadable answer from ${target.host}.`, cause }),
        });
        if (!response.ok) {
          return yield* Effect.fail(
            new RequestError({ message: `${target.host} answered ${response.status}: ${body.slice(0, 300)}` }),
          );
        }
        sessionId = response.headers.get('mcp-session-id') ?? sessionId;
        return yield* Effect.try({
          try: () => readMessages(response.headers.get('content-type') ?? '', body),
          catch: (cause) => new RequestError({ message: `Unreadable answer from ${target.host}.`, cause }),
        });
      });

    const request = (method: string, params?: Readonly<Record<string, unknown>>) =>
      Effect.gen(function* () {
        const id = nextId++;
        const messages = yield* post({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
        const answer = messages.find((message) => isRecord(message) && message.id === id);
        if (!isRecord(answer)) {
          return yield* Effect.fail(new RequestError({ message: `${target.host} sent no answer to ${method}.` }));
        }
        if (isRecord(answer.error)) {
          return yield* Effect.fail(
            new RequestError({
              message: `${target.host} refused ${method}: ${stringOf(answer.error.message) ?? 'no reason given'}`,
            }),
          );
        }
        return answer.result;
      });

    const initialized = yield* request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO,
    });
    protocolVersion = (isRecord(initialized) && stringOf(initialized.protocolVersion)) || PROTOCOL_VERSION;
    yield* post({ jsonrpc: '2.0', method: 'notifications/initialized' });

    const close = Effect.suspend(() =>
      sessionId
        ? send(options.transport, target, { method: 'DELETE', headers: headers() }, options.timeout).pipe(Effect.ignore)
        : Effect.void,
    );
    return { request, close };
  });

const MAX_TOOL_PAGES = 5;

/** Every tool the server lists, following its cursor a few pages at most. */
export const listTools = (session: Session): Effect.Effect<Tool[], RequestError> =>
  Effect.gen(function* () {
    const tools: Tool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_TOOL_PAGES; page++) {
      const result = yield* session.request('tools/list', cursor ? { cursor } : undefined);
      const listed = isRecord(result) && Array.isArray(result.tools) ? result.tools : [];
      for (const tool of listed) {
        const name = isRecord(tool) ? stringOf(tool.name) : undefined;
        if (!isRecord(tool) || !name) {
          continue;
        }
        const schema = isRecord(tool.inputSchema) ? tool.inputSchema : {};
        const description = stringOf(tool.description);
        tools.push({
          name,
          ...(description ? { description } : {}),
          parameters: isRecord(schema.properties) ? Object.keys(schema.properties) : [],
          required: Array.isArray(schema.required) ? schema.required.filter((field) => typeof field === 'string') : [],
        });
      }
      cursor = isRecord(result) ? stringOf(result.nextCursor) : undefined;
      if (!cursor) {
        break;
      }
    }
    return tools;
  });

/**
 * Calls a tool and returns what it answered: its structured content where it gave some, else its text, parsed as
 * JSON where it is JSON. The answer is the server's data, passed on as it is.
 */
export const callTool = (session: Session, name: string, args: Schema.Json): Effect.Effect<Schema.Json, RequestError> =>
  Effect.gen(function* () {
    const result = yield* session.request('tools/call', {
      name,
      arguments: isRecord(args) ? args : {},
    });
    if (!isRecord(result)) {
      return yield* Effect.fail(new RequestError({ message: `The tool ${name} answered with nothing readable.` }));
    }
    const text = (Array.isArray(result.content) ? result.content : [])
      .flatMap((part) => (isRecord(part) && part.type === 'text' && typeof part.text === 'string' ? [part.text] : []))
      .join('\n');
    if (result.isError === true) {
      return yield* Effect.fail(new RequestError({ message: `The tool ${name} failed: ${text.slice(0, 500)}` }));
    }
    if (result.structuredContent !== undefined) {
      return toJson(result.structuredContent);
    }
    try {
      const parsed: Schema.Json = JSON.parse(text);
      return parsed;
    } catch {
      return text;
    }
  });

/** A value read from a JSON answer, narrowed back to JSON. */
const toJson = (value: unknown): Schema.Json => {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(toJson);
  }
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, toJson(field)]));
  }
  return null;
};
