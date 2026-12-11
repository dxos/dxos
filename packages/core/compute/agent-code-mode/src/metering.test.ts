//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import { describe, expect, onTestFinished, test } from 'vitest';

import { callTool } from '@dxos/ai';
import * as Budget from '@dxos/compute/Budget';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as Trace from '@dxos/compute/Trace';
import { Database } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import { EffectDialect } from './dialect-effect.ts';
import { EVAL_TOOL_NAME, labelEvaluation, makeEvalToolkit } from './eval-tool.ts';
import type * as Runner from './Runner.ts';
import * as Sandbox from './Sandbox.ts';
import { makeProcessManager } from './testing/process-manager.ts';

const REGISTRY = 'paid.test';

/** Priced as Apify lists an actor: a start fee and a price per dataset item. */
const scraper = ServiceRegistry.listing({
  registry: REGISTRY,
  name: 'scraper',
  methods: ['run'],
  metadata: {
    title: 'Scraper',
    description: 'Scrapes pages.',
    source: REGISTRY,
    pricing: { model: 'PAY_PER_EVENT', free: false, startUsd: 0.005, perResultUsd: 0.002 },
  },
});

/** Priced per second, but its answer states what the call cost, as a video generator's clip does. */
const video = ServiceRegistry.listing({
  registry: REGISTRY,
  name: 'video',
  methods: ['generate'],
  metadata: { title: 'Video', description: 'Makes clips.', source: REGISTRY, pricePerSecond: 0.1 },
});

const registry: ServiceRegistry.ServiceRegistry = {
  id: REGISTRY,
  name: 'Paid',
  size: Effect.succeed({ count: 2, exact: true }),
  search: (request) =>
    Effect.succeed([scraper, video].filter((info) => request.key === undefined || request.key === info.key)),
  resolve: (listing) =>
    Effect.succeed(
      ServiceRegistry.client(listing, (method) =>
        Effect.succeed(method === 'run' ? [{ id: 1 }, { id: 2 }, { id: 3 }] : { url: 'clip', duration: 4, cost: 0.36 }),
      ),
    ),
};

describe('metered service calls', () => {
  test('a broker call through the eval tool writes a priced service-call event carrying the tool call', async () => {
    const builder = new EchoTestBuilder();
    await builder.open();
    onTestFinished(async () => void (await builder.close()));
    const db = await (await builder.createPeer()).createDatabase();

    const messages: Trace.Message[] = [];
    const { manager, dispose } = await makeProcessManager(ServiceBroker.fromRegistries([registry]), {
      write: (message) => void messages.push(message),
    });
    onTestFinished(dispose);

    const runtime = Context.make(Database.Service, { db }).pipe(
      Context.add(Operation.Service, {
        invoke: () => Effect.die('No operations.'),
        schedule: () => Effect.die('No operations.'),
        invokePromise: () => Promise.resolve({ error: new Error('No operations.') }),
      }),
      Context.add(Process.ManagerService, manager),
    );

    const result = await EffectEx.runPromise(
      Effect.gen(function* () {
        const toolkit = makeEvalToolkit({
          dialect: EffectDialect,
          sandbox: Sandbox.inProcess,
          runtime,
          operations: [],
        });
        return yield* callTool(yield* toolkit.handlers, {
          _tag: 'toolCall',
          toolCallId: 'tc-1',
          name: EVAL_TOOL_NAME,
          input: JSON.stringify({
            title: 'Scrape cafes and make a clip',
            code: `
              const [scraper] = yield* ServiceBroker.query('${scraper.key}');
              const items = yield* (yield* scraper).run({ query: 'cafes' });
              const [video] = yield* ServiceBroker.query('${video.key}');
              const clip = yield* (yield* video).generate({ prompt: 'waves', duration: 4 });
              yield* print(items.length, clip.url);
            `,
          }),
          providerExecuted: false,
        });
      }),
    );
    expect(result.error).toBeUndefined();

    const events = messages.flatMap((message) => Trace.flatten(message));
    const calls = events.filter((event) => Trace.isOfType(Trace.ServiceCall, event));
    // Rounded to a millionth of a dollar, so a sum of listed prices compares exactly.
    const read = calls.map(({ data, meta }) => ({
      ...data,
      costUsd: Math.round(data.costUsd * 1e6) / 1e6,
      start: 0,
      end: 0,
      metaToolCallId: meta.toolCallId,
    }));
    expect(read).toEqual([
      // The start fee and three items at the listed price.
      {
        service: scraper.key,
        method: 'run',
        toolCallId: 'tc-1',
        costUsd: 0.011,
        start: 0,
        end: 0,
        metaToolCallId: 'tc-1',
      },
      // What the clip says it cost, not the listing's price times its seconds.
      {
        service: video.key,
        method: 'generate',
        toolCallId: 'tc-1',
        costUsd: 0.36,
        start: 0,
        end: 0,
        metaToolCallId: 'tc-1',
      },
    ]);
    expect(calls.every(({ isEphemeral }) => !isEphemeral)).toBe(true);

    const records = Budget.fromTrace(events);
    expect(Budget.total(Budget.forToolCall(records, 'tc-1'))).toBeCloseTo(0.371);
  }, 30_000);

  test('an operation the code invokes runs for the tool call, so its own broker calls are billed to it', async () => {
    const builder = new EchoTestBuilder();
    await builder.open();
    onTestFinished(async () => void (await builder.close()));
    const db = await (await builder.createPeer()).createDatabase();
    const { manager, dispose } = await makeProcessManager(ServiceBroker.empty);
    onTestFinished(dispose);

    // The turn's operations, which spawn each invocation's process with the tool call they read here.
    const seen: (string | undefined)[] = [];
    const observe = Trace.CurrentToolCall.pipe(Effect.map((toolCallId) => void seen.push(toolCallId)));
    const runtime = Context.make(Database.Service, { db }).pipe(
      Context.add(Operation.Service, {
        invoke: () => Effect.die('No operations.'),
        schedule: () => Effect.die('No operations.'),
        invokePromise: () => Promise.resolve({ error: new Error('No operations.') }),
      }),
      Context.add(Process.ManagerService, manager),
    );

    const result = await EffectEx.runPromise(
      Effect.gen(function* () {
        const toolkit = makeEvalToolkit({
          dialect: EffectDialect,
          sandbox: Sandbox.inProcess,
          runtime,
          operations: [{ name: 'probe', parameters: {}, invoke: () => observe }],
        });
        return yield* callTool(yield* toolkit.handlers, {
          _tag: 'toolCall',
          toolCallId: 'tc-7',
          name: EVAL_TOOL_NAME,
          input: JSON.stringify({ title: 'Run the program', code: 'yield* Tools.probe({});' }),
          providerExecuted: false,
        });
      }),
    );
    expect(result.error).toBeUndefined();
    expect(seen).toEqual(['tc-7']);
  }, 30_000);

  test('an evaluation records the services its code called, so its row is named after them', async () => {
    const builder = new EchoTestBuilder();
    await builder.open();
    onTestFinished(async () => void (await builder.close()));
    const db = await (await builder.createPeer()).createDatabase();
    const { manager, dispose } = await makeProcessManager(ServiceBroker.fromRegistries([registry]));
    onTestFinished(dispose);

    const runtime = Context.make(Database.Service, { db }).pipe(
      Context.add(Operation.Service, {
        invoke: () => Effect.die('No operations.'),
        schedule: () => Effect.die('No operations.'),
        invokePromise: () => Promise.resolve({ error: new Error('No operations.') }),
      }),
      Context.add(Process.ManagerService, manager),
    );

    const evaluations: Runner.Evaluation[] = [];
    const operations = [{ name: 'save', parameters: {}, invoke: () => Effect.void }];
    const result = await EffectEx.runPromise(
      Effect.gen(function* () {
        const toolkit = makeEvalToolkit({
          dialect: EffectDialect,
          sandbox: Sandbox.inProcess,
          runtime,
          operations,
          onEvaluated: (evaluation) => void evaluations.push(evaluation),
        });
        return yield* callTool(yield* toolkit.handlers, {
          _tag: 'toolCall',
          toolCallId: 'tc-2',
          name: EVAL_TOOL_NAME,
          input: JSON.stringify({
            title: 'Make a clip of waves',
            code: `
              const { services } = yield* ServiceBroker.search({ text: 'clips' });
              const [video] = yield* ServiceBroker.query(services.find((service) => service.methods.includes('generate')).key);
              const clip = yield* (yield* video).generate({ prompt: 'waves', duration: 4 });
              yield* Tools.save({});
              yield* print(clip.url);
            `,
          }),
          providerExecuted: false,
        });
      }),
    );
    expect(result.error).toBeUndefined();
    expect(evaluations.map(({ services }) => services)).toEqual([
      [{ key: video.key, method: 'generate', name: 'Video' }],
    ]);
    // The call's title wins over the services and operations, as it does on the call.
    expect(labelEvaluation(operations)(evaluations[0])).toEqual({ displayName: 'Make a clip of waves' });
    // Untitled, the service first: it is what the program did, the operation after it bookkeeping.
    const { code, invocations, services } = evaluations[0];
    expect(labelEvaluation(operations)({ code, invocations, services })).toEqual({ displayName: 'Video, save' });
    expect(labelEvaluation(operations)({ code: 'yield* Tools.save({});', invocations: [] })).toEqual({
      displayName: 'save',
    });
  }, 30_000);
});
