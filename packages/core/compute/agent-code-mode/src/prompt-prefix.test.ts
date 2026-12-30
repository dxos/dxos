//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { AiModelResolver, Model } from '@dxos/ai';
import { AiProtocol, EdgeResolver } from '@dxos/ai/protocol';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';

import { EVAL_TOOL_NAME } from './eval-tool.ts';
import { makeCodeModeTurnProducer } from './producer.ts';
import { decodeRequest, findDivergence } from './testing/prompt-prefix.ts';

/** Tool calls the scripted provider makes in every turn before it answers. */
const CALLS_PER_TURN = 2;
const STEPS_PER_TURN = CALLS_PER_TURN + 1;

/** More than twice the turns a compaction leaves whole, so that anything done to old turns before one would show. */
const TURNS = 11;

/** Results the model has received since the last prompt. */
const resultsInTurn = ({ prompt }: AiProtocol.GenerateRequest): number =>
  prompt.slice(prompt.findLastIndex(({ role }) => role === 'user') + 1).filter(({ role }) => role === 'tool').length;

type ToolCall = { readonly name: string; readonly params: Schema.Json };

/** EDGE's end of the wire: records each request as it was sent, and streams back a tool call or the turn's answer. */
const recordingEdge = (requests: AiProtocol.GenerateRequest[], call: ToolCall) =>
  AiModelResolver.buildAiService.pipe(
    Layer.provide(EdgeResolver.make({ baseUrl: 'http://edge.test/ai' })),
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.sync(() => {
            const body = decodeRequest(
              request.body._tag === 'Uint8Array' ? new TextDecoder().decode(request.body.body) : '',
            );
            const index = requests.push(body);
            return HttpClientResponse.fromWeb(
              request,
              new Response(events(index, body, call).map(AiProtocol.formatSseEvent).join(''), {
                headers: { 'content-type': 'text/event-stream' },
              }),
            );
          }),
        ),
      ),
    ),
  );

const events = (index: number, request: AiProtocol.GenerateRequest, call: ToolCall): AiProtocol.StreamEvent[] => {
  const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } };
  if (resultsInTurn(request) >= CALLS_PER_TURN) {
    return [
      { type: 'text-start', id: 'text' },
      { type: 'text-delta', id: 'text', delta: `Answer ${index}.` },
      { type: 'text-end', id: 'text' },
      { type: 'finish', reason: 'stop', usage },
    ];
  }
  const id = `call-${index}`;
  return [
    { type: 'tool-params-start', id, name: call.name },
    { type: 'tool-params-delta', id, delta: JSON.stringify(call.params) },
    { type: 'tool-params-end', id },
    { type: 'tool-call', id, ...call, metadata: { google: { thoughtSignature: `signature-${index}` } } },
    { type: 'finish', reason: 'tool-calls', usage },
  ];
};

const Count = Operation.make({
  meta: { key: DXN.make('com.example.operation.count'), name: 'Count', description: 'Counts the letters of a text.' },
  input: Schema.Struct({ text: Schema.String }),
  output: Schema.Number,
});

const CountSkill = Skill.make({
  key: 'com.example.skill.count',
  name: 'Counting',
  tools: Skill.toolDefinitions({ operations: [Count] }),
});

type Mode = {
  readonly name: string;
  readonly call: ToolCall;
  readonly options: Parameters<typeof AssistantTestLayer>[0];
};

const MODES: readonly Mode[] = [
  {
    name: 'code mode',
    call: { name: EVAL_TOOL_NAME, params: { title: 'Print', code: "print('x'.repeat(200));" } },
    options: { agent: { makeTurnProducer: makeCodeModeTurnProducer() } },
  },
  {
    name: 'standard mode',
    call: { name: Skill.toolName(Count), params: { text: 'abc' } },
    options: {
      operationHandlers: OperationHandlerSet.make(
        Count.pipe(Operation.withHandler(({ text }) => Effect.succeed(text.length))),
      ),
    },
  },
];

// A provider reads from its cache only the part of a request that repeats the start of an earlier one, so every request
// has to begin with the whole of the request before it.
describe.each(MODES)('the prompt prefix in $name', ({ call, options }) => {
  const requests: AiProtocol.GenerateRequest[] = [];

  it.effect(
    'every request begins with the one before it, however many turns the conversation has',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [CountSkill] });
        for (let turn = 1; turn <= TURNS; turn++) {
          yield* session.submitPrompt(`Question ${turn}.`);
          yield* session.waitForCompletion();
        }
        expect(requests).toHaveLength(TURNS * STEPS_PER_TURN);
        // The steps did run: a failing tool would leave the same shape with an error in it.
        expect(JSON.stringify(requests)).not.toContain('"isFailure":true');

        const diverged = requests.slice(1).flatMap((request, index) => {
          const divergence = findDivergence(requests[index], request);
          return divergence ? [{ turn: Math.floor((index + 1) / STEPS_PER_TURN) + 1, divergence }] : [];
        });
        expect(diverged).toEqual([]);
      },
      Effect.provide(
        AssistantTestLayer({
          ...options,
          skills: [CountSkill],
          model: Model.gemini4Carbon.id,
          aiService: recordingEdge(requests, call),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});

describe('findDivergence', () => {
  const request = (result: Schema.Json, options?: AiProtocol.ProviderOptions): AiProtocol.GenerateRequest => ({
    model: Model.gemini4Carbon.id,
    prompt: [
      {
        role: 'tool',
        content: [{ type: 'tool-result', id: 'call', name: 'count', isFailure: false, result }],
        ...(options ? { options } : {}),
      },
    ],
  });

  it('compares the whole of a tool result, whatever its properties are named', () => {
    expect(findDivergence(request({ anthropic: 1 }), request({ anthropic: 2 }))?.at).toBe('prompt part 0');
  });

  it('tells two messages from one that holds the parts of both', () => {
    const prompt = (...messages: string[][]): AiProtocol.GenerateRequest => ({
      model: Model.gemini4Carbon.id,
      prompt: messages.map((texts) => ({ role: 'user', content: texts.map((text) => ({ type: 'text', text })) })),
    });
    expect(findDivergence(prompt(['A'], ['B']), prompt(['A', 'B']))?.at).toBe('prompt part 1');
    expect(findDivergence(prompt(['A']), prompt(['A'], ['B']))).toBeUndefined();
  });

  it('leaves out the cache marker, which moves to the last message of every request', () => {
    const marker = { anthropic: { cacheControl: { type: 'ephemeral', ttl: '5m' } } };
    expect(findDivergence(request('a', marker), request('a'))).toBeUndefined();
  });
});
