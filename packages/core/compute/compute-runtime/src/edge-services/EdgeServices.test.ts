//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { AiService } from '@dxos/ai';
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
