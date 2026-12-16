//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { AiProtocol, AiService, Model } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import { Database, Registry } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import { type EdgeFunctionEnv, type TraceProtocol } from '@dxos/protocols';

import * as EdgeServices from './EdgeServices.ts';

const disposable = { [Symbol.dispose]: () => {} };

const run = <A, E>(effect: Effect.Effect<A, E, EdgeServices.Services>, roots = Context.empty()) =>
  EffectEx.runPromise(effect.pipe(Effect.provide(EdgeServices.layer(roots))));

describe('EdgeServices', () => {
  test('every service resolves with no roots', async ({ expect }) => {
    const registry = await run(Registry.Service);
    expect(registry).toBeDefined();
    const ai = await run(AiService.AiService);
    expect(ai).toBeDefined();
    // `notAvailable` forms: present, and failing only when used.
    const exit = await Effect.runPromiseExit(
      Effect.flatMap(Database.Service, (service) => Effect.sync(() => service.db)).pipe(
        Effect.provide(EdgeServices.layer(Context.empty())),
      ),
    );
    expect(exit._tag).toBe('Failure');
  });

  test('a model Anthropic does not develop is served through the AI protocol', async ({ expect }) => {
    const requests: { path: string; body: unknown }[] = [];
    const proxy: EdgeFunctionEnv.FunctionsAiService = {
      fetch: async (request) => {
        requests.push({ path: new URL(request.url).pathname, body: await request.json() });
        return Object.assign(Response.json({ parts: [{ type: 'text', text: 'sunny' }] }), disposable);
      },
    };
    const response = await run(
      Effect.gen(function* () {
        const ai = yield* AiService.AiService;
        return yield* LanguageModel.generateText({ prompt: 'weather?' }).pipe(
          Effect.provide(ai.languageModel(Model.gemini31ProPreview.id)),
        );
      }),
      Context.make(EdgeServices.HostContext.AiProxy, proxy),
    );
    expect(response.text).toBe('sunny');
    expect(requests).toHaveLength(1);
    expect(requests[0].path).toBe(AiProtocol.GENERATE_PATH);
    const request = Schema.decodeUnknownSync(AiProtocol.GenerateRequest)(requests[0].body);
    expect(request.model).toBe(Model.gemini31ProPreview.id);
  });

  test('trace events reach the host writer', async ({ expect }) => {
    const written: TraceProtocol.Event[][] = [];
    const writer: TraceProtocol.TraceService = { write: (events) => void written.push([...events]) };
    await run(
      Effect.flatMap(Trace.TraceService, (service) =>
        Effect.sync(() => service.write(Trace.OperationStart, { key: 'op', name: 'Op' })),
      ),
      Context.make(EdgeServices.HostContext.TraceWriter, writer),
    );
    expect(written.flat().map((event) => event.key)).toEqual([Trace.OperationStart.key]);
  });

  test('operations route through the host functions service', async ({ expect }) => {
    const calls: string[] = [];
    const functions: EdgeFunctionEnv.FunctionsService = {
      query: async () => Object.assign([], disposable),
      invoke: async (deploymentId) => {
        calls.push(deploymentId);
        return { _kind: 'success' as const, data: 'done', ...disposable };
      },
    };
    const op = Operation.make({
      meta: { key: DXN.make('com.example.operation.routed'), name: 'Op', deployedId: 'deployed-1' },
      input: Schema.Void,
      output: Schema.Unknown,
    });
    const output = await run(
      Effect.flatMap(Operation.Service, (service) => service.invoke(op, undefined)),
      Context.make(EdgeServices.HostContext.FunctionsRouter, functions),
    );
    expect(output).toBe('done');
    expect(calls).toEqual(['deployed-1']);
  });
});
