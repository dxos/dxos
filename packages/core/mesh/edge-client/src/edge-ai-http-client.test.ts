//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import { createServer } from 'node:http';
import { describe, onTestFinished, test } from 'vitest';

import { EdgeAiHttpClient, patchAnthropicMessagesRequestBody } from './edge-ai-http-client.ts';
import { EdgeHttpClient } from './edge-http-client.ts';

describe('EdgeAiHttpClient', () => {
  test('sends the length of the body it patched, not of the one it was given', async ({ expect }) => {
    const server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(chunk));
      request.on('end', () => {
        response.setHeader('content-type', 'application/json');
        response.end(
          JSON.stringify({ length: request.headers['content-length'], body: Buffer.concat(chunks).toString() }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => void server.close());
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const client = new EdgeHttpClient(`http://127.0.0.1:${port}`);

    const sent = { tools: [{ name: 'delegate-task', input_schema: { type: 'object' } }] };
    const received = await HttpClient.execute(
      HttpClientRequest.post('http://edge.internal/v1/messages').pipe(HttpClientRequest.bodyJsonUnsafe(sent)),
    ).pipe(
      Effect.flatMap((response) => response.json),
      Effect.provide(EdgeAiHttpClient.layer(() => client)),
      Effect.runPromise,
    );

    const body = JSON.stringify({ tools: [{ ...sent.tools[0], eager_input_streaming: true }] });
    expect(received).toEqual({ length: String(body.length), body });
  });
});

describe('patchAnthropicMessagesRequestBody', () => {
  test('adds eager_input_streaming to user-defined tools', ({ expect }) => {
    const body = JSON.stringify({
      model: 'claude-sonnet-4-6',
      stream: true,
      tools: [
        {
          name: 'delegate-task',
          description: 'Delegate work',
          input_schema: { type: 'object', properties: { title: { type: 'string' } } },
        },
        {
          name: 'bash',
          type: 'bash_20250124',
        },
      ],
    });

    const patched = JSON.parse(patchAnthropicMessagesRequestBody(body) as string);

    expect(patched.tools[0]).toMatchObject({ eager_input_streaming: true });
    expect(patched.tools[1]).not.toHaveProperty('eager_input_streaming');
  });

  test('leaves non-json bodies unchanged', ({ expect }) => {
    const body = 'not-json';
    expect(patchAnthropicMessagesRequestBody(body)).toBe(body);
  });
});
