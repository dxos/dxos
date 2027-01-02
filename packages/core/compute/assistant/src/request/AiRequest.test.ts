//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as TestClock from 'effect/testing/TestClock';
import * as Tracer from 'effect/Tracer';

import { Model, OpaqueToolkit, ToolExecutionService, ToolResolverService } from '@dxos/ai';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { operationServiceLayerNoop } from '@dxos/compute/testing';
import * as Trace from '@dxos/compute/Trace';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { registryLayerNoop } from '@dxos/echo/testing';
import * as OtelTracer from '@dxos/effect/OtelTracer';
import { ContentBlock, Message } from '@dxos/types';

import * as AiRequest from './AiRequest.ts';

const { text, toolCall, layer } = ScriptedLanguageModel;

// Real handler, so a scripted tool call drives a genuine tool-call → result → continue cycle.
const TestToolkit = Toolkit.make(
  Tool.make('Echo', {
    description: 'Returns its input value verbatim.',
    parameters: Schema.Struct({
      value: Schema.String.annotate({ description: 'The value to echo.' }),
    }),
    success: Schema.Struct({ value: Schema.String }),
    failure: Schema.Never,
  }),
);

const toolkit = OpaqueToolkit.make(
  TestToolkit,
  TestToolkit.toLayer({
    Echo: ({ value }) => Effect.succeed({ value }),
  }),
);

// `RunRequirements` types several services `run()` never yields on this path, hence the noops below.
const testLayer = (script: ScriptedLanguageModel.Script) =>
  Layer.mergeAll(
    layer(script),
    ToolExecutionService.layerEmpty,
    ToolResolverService.layerEmpty,
    TestDatabaseLayer(),
    registryLayerNoop,
    operationServiceLayerNoop,
    Trace.testTraceService().pipe(Layer.provide(Trace.layerNoop)),
  );

// Lower-level counterpart to `scripted-loop.test.ts` (`@dxos/agent-runtime`): same loop shapes, no `AssistantTestLayer`.
describe('AiRequest.Request.run (scripted model)', () => {
  it.effect('completes in one turn when the model emits no tool calls', () =>
    Effect.gen(function* () {
      const request = new AiRequest.Request();
      const messages = yield* request.run({ prompt: 'Say hi.', history: [] });

      expect(textOf(messages)).toContain('Hi there.');
      expect(request.toolCalls).toEqual(0);
    }).pipe(Effect.provide(testLayer([{ parts: [text('Hi there.')] }]))),
  );

  it.effect('executes a tool call, feeds the result back, then stops', () =>
    Effect.gen(function* () {
      const request = new AiRequest.Request();
      const messages = yield* request.run({ toolkit, prompt: 'Echo hello.', history: [] });

      expect(toolResultsOf(messages)).toHaveLength(1);
      expect(textOf(messages)).toContain('Echoed the value.');
      expect(request.toolCalls).toEqual(1);
    }).pipe(
      Effect.provide(
        testLayer([{ parts: [toolCall('Echo', { value: 'hello' })] }, { parts: [text('Echoed the value.')] }]),
      ),
    ),
  );

  it.effect("states today's date in the system prompt of every model call", () => {
    const systems: string[] = [];
    return Effect.gen(function* () {
      yield* TestClock.setTime(Date.UTC(2026, 10, 19, 9, 30));
      yield* new AiRequest.Request().run({ toolkit, system: 'Base prompt.', prompt: 'Echo hello.', history: [] });

      expect(systems).toHaveLength(2);
      for (const system of systems) {
        expect(system).toContain('## Current Date\n\nToday is Thursday, 2026-11-19 (UTC).');
      }
    }).pipe(
      Effect.provide(
        testLayer((request, index) => {
          systems.push(request.system);
          return index === 0 ? { parts: [toolCall('Echo', { value: 'hello' })] } : { parts: [text('Echoed.')] };
        }),
      ),
    );
  });

  it.effect('counts what the system prompt and tools grew by since the provider last reported a size', () => {
    const asked: string[] = [];
    return Effect.gen(function* () {
      const request = new AiRequest.Request();
      const history = [
        Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: 'ALPHA' }] }),
        Message.make({ sender: { role: 'assistant' }, blocks: [{ _tag: 'text', text: 'word '.repeat(20_000) }] }),
      ];
      yield* request.begin({ prompt: 'Echo hello.', history });
      yield* request.runAgentTurn({ system: 'Short.', toolkit });
      yield* request.runTools({ toolkit });
      yield* request.runAgentTurn({ system: 'rule '.repeat(25_000), toolkit });

      // 30,000 reported is far below 80% of 60,000, and only the longer system prompt passes it.
      expect(asked.map((system) => system.includes('You summarize the earlier part'))).toEqual([false, true, false]);
    }).pipe(
      Effect.provideService(Model.CurrentLimits, { contextWindow: 60_000, maxTokens: 4_000 }),
      Effect.provide(
        testLayer((request, index) => {
          asked.push(request.system);
          return index === 0
            ? { parts: [toolCall('Echo', { value: 'hello' })], inputTokens: 30_000 }
            : { parts: [text('Done.')] };
        }),
      ),
    );
  });

  it.effect('iterates until the model stops, feeding each tool result back', () =>
    Effect.gen(function* () {
      const request = new AiRequest.Request();
      const messages = yield* request.run({ toolkit, prompt: 'Echo twice.', history: [] });

      expect(toolResultsOf(messages)).toHaveLength(2);
      expect(textOf(messages)).toContain('All done.');
      expect(request.toolCalls).toEqual(2);
    }).pipe(
      Effect.provide(
        testLayer([
          { parts: [toolCall('Echo', { value: 'first' })] },
          { parts: [toolCall('Echo', { value: 'second' })] },
          { parts: [text('All done.')] },
        ]),
      ),
    ),
  );
});

const textOf = (messages: readonly Message.Message[]): string =>
  messages
    .flatMap((message) => message.blocks)
    .filter(ContentBlock.is('text'))
    .map((block) => block.text)
    .join('');

const toolResultsOf = (messages: readonly Message.Message[]) =>
  messages.flatMap((message) => message.blocks).filter(ContentBlock.is('toolResult'));

describe('AiRequest.Request.run (telemetry)', () => {
  it.effect('reports the tool call as a tool span, named after the tool', () =>
    Effect.gen(function* () {
      const exporter = new InMemorySpanExporter();
      const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });

      const request = new AiRequest.Request();
      yield* request
        .run({ toolkit, prompt: 'Echo hello.', history: [] })
        .pipe(Effect.provideService(Tracer.Tracer, OtelTracer.make(provider, 'test')));
      yield* Effect.promise(() => provider.forceFlush());

      const toolSpan = exporter.getFinishedSpans().find(({ name }) => name === 'callTool');
      expect(toolSpan?.attributes['dxos.ai.kind']).toEqual('tool');
      expect(toolSpan?.attributes['dxos.ai.name']).toEqual('Echo');
      expect(JSON.parse(String(toolSpan?.attributes['dxos.ai.input']))).toEqual({ value: 'hello' });
      expect(JSON.parse(String(toolSpan?.attributes['dxos.ai.output']))).toEqual({ value: 'hello' });
    }).pipe(
      Effect.provide(
        testLayer([{ parts: [toolCall('Echo', { value: 'hello' })] }, { parts: [text('Echoed the value.')] }]),
      ),
    ),
  );

  it.effect('reports every model call of a turn', () =>
    Effect.gen(function* () {
      const exporter = new InMemorySpanExporter();
      const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });

      const request = new AiRequest.Request();
      yield* request
        .run({ toolkit, prompt: 'Echo hello.', history: [] })
        .pipe(Effect.provideService(Tracer.Tracer, OtelTracer.make(provider, 'test')));
      yield* Effect.promise(() => provider.forceFlush());

      const modelSpans = exporter.getFinishedSpans().filter(({ name }) => name.startsWith('LanguageModel.'));
      expect(modelSpans).toHaveLength(2);
      expect(modelSpans.every((span) => span.attributes['gen_ai.provider.name'] !== undefined)).toEqual(true);
    }).pipe(
      Effect.provide(
        testLayer([{ parts: [toolCall('Echo', { value: 'hello' })] }, { parts: [text('Echoed the value.')] }]),
      ),
    ),
  );
});
