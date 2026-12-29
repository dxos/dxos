//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, expect, onTestFinished, test } from 'vitest';

import { Trigger } from '@dxos/async';
// Loads the services host that `TestBuilder` opens, or the first test spends its time limit on loading it.
import '@dxos/client/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Script from '@dxos/compute/Script';
import { Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import { DetailedCellError } from '@dxos/vendor-hyperformula';

import { ComputeGraphRegistry, defaultPlugins } from './compute-graph-registry.ts';
import { type FunctionsRuntimeProvider } from './compute-graph-registry.ts';
import { isPending } from './functions/index.ts';
import { TestBuilder, createMockedComputeRuntimeProvider } from './testing/index.ts';

const AddDefinition = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.test.compute.add'),
    name: 'add',
    description: 'Adds two numbers',
  },
  input: Schema.Struct({ a: Schema.Number, b: Schema.Number }),
  output: Schema.Number,
  services: [],
});

const add = AddDefinition.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ a, b }) {
      return a + b;
    }),
  ),
);

describe('ComputeGraphRegistry', () => {
  test('invokes user function through compute graph', async () => {
    const computeRuntime = createMockedComputeRuntimeProvider({
      functions: OperationHandlerSet.make(add),
    });
    const testBuilder = new TestBuilder({
      types: [Operation.PersistentOperation],
      computeRuntime,
    });
    await testBuilder.open();
    onTestFinished(async () => {
      await testBuilder.close();
    });

    const space = await testBuilder.client.spaces.create();

    // Register Edge function plugin and runtime in the registry.
    const registry = new ComputeGraphRegistry({
      plugins: defaultPlugins,
      computeRuntime,
    });
    await registry.open();
    onTestFinished(async () => {
      await registry.close();
    });

    const graph = registry.createGraph(space);
    await graph.open();
    onTestFinished(async () => {
      await graph.close();
    });

    const functionObj = Operation.serialize(add);
    Obj.update(functionObj, (functionObj) => {
      functionObj.binding = 'ADD';
    });
    space.db.add(functionObj);

    const node = await graph.getOrCreateNode('sheet').open();

    // Wait for value update after async invocation completes.
    const trigger = new Trigger<number>();
    node.update.on(() => {
      const value = node.getValue({ row: 0, col: 0 });
      if (typeof value === 'number') {
        trigger.wake(value);
      }
    });

    // Set formula using binding; graph will map to DX("ADD", ...)
    node.setValue({ row: 0, col: 0 }, '=ADD(2, 3)');

    const result = await trigger.wait();
    expect(result).to.equal(5);

    // Sanity check: mapping to fully qualified id works as well.
    const bindingId = graph.mapFunctionBindingToId('ADD(2, 3)');
    expect(bindingId.startsWith(`${Obj.getURI(functionObj)}`)).to.be.true;
  });

  test('adding a function binding updates autocomplete and enables execution', async () => {
    const computeRuntime = createMockedComputeRuntimeProvider({
      functions: OperationHandlerSet.make(add),
    });
    const testBuilder = new TestBuilder({
      types: [Operation.PersistentOperation],
      computeRuntime,
    });
    await testBuilder.open();
    onTestFinished(async () => {
      await testBuilder.close();
    });

    const space = await testBuilder.client.spaces.create();

    const registry = new ComputeGraphRegistry({
      plugins: defaultPlugins,
      computeRuntime,
    });
    await registry.open();
    onTestFinished(async () => {
      await registry.close();
    });

    const graph = registry.createGraph(space);
    await graph.open();
    onTestFinished(async () => {
      await graph.close();
    });

    // Initially there should be no echo functions.
    expect(graph.getFunctions({ standard: false, echo: true }).length).to.equal(0);

    // Subscribe for function updates.
    const functionsUpdated = new Trigger<void>();
    const unsubscribe = graph.update.on((e) => {
      if (e.type === 'functionsUpdated') {
        functionsUpdated.wake();
      }
    });
    onTestFinished(unsubscribe);

    const functionObj = Operation.serialize(add);
    Obj.update(functionObj, (functionObj) => {
      functionObj.binding = 'ADD';
    });
    space.db.add(functionObj);

    await functionsUpdated.wait();

    // Autocomplete should now include the binding.
    const echoFunctions = graph.getFunctions({ standard: false, echo: true }).map((fn) => fn.name);
    expect(echoFunctions).toContain('ADD');

    // And the binding should execute when used in a formula.
    const node = await graph.getOrCreateNode('sheet').open();
    onTestFinished(async () => {
      await node.close();
    });

    const valueSettled = new Trigger<number>();
    node.update.on(() => {
      const value = node.getValue({ row: 0, col: 0 });
      if (typeof value === 'number') {
        valueSettled.wake(value);
      }
    });

    node.setValue({ row: 0, col: 0 }, '=ADD(2, 3)');
    const result = await valueSettled.wait();
    expect(result).to.equal(5);
  });

  test('calls a script by its name with no deploy, nested in another call', async () => {
    const invocations: { script?: string; input: unknown }[] = [];
    const { space, graph } = await openScriptGraph((op, input) => {
      const source = Operation.isScript(op) ? op.source : undefined;
      invocations.push({ script: source?._tag === 'object' ? source.script.uri.toString() : undefined, input });
      const [a, b] = input as number[];
      return Effect.succeed(a + b);
    });

    const functionsUpdated = graph.update.waitFor(
      ({ type }) => type === 'functionsUpdated' && graph.getFunctions({ standard: false, echo: true }).length > 0,
    );
    const script = space.db.add(Script.make({ name: 'Add', binding: 'PLUS' }));
    await functionsUpdated;
    expect(graph.getFunctions({ standard: false, echo: true }).map(({ name }) => name)).toEqual(['PLUS']);

    const node = await graph.getOrCreateNode('sheet').open();
    onTestFinished(async () => {
      await node.close();
    });
    const valueSettled = new Trigger<number>();
    node.update.on(() => {
      const value = node.getValue({ row: 0, col: 0 });
      if (typeof value === 'number') {
        valueSettled.wake(value);
      }
    });

    node.setValue({ row: 0, col: 0 }, '=ROUND(PLUS(2, 3) * 2, 0)');
    // Until the call answers, the formula built on it is pending rather than computed with zero.
    expect(isPending(graph.hf.getCellValue({ sheet: node.sheetId, row: 0, col: 0 }))).to.be.true;
    expect(await valueSettled.wait()).to.equal(10);
    expect(invocations).toEqual([{ script: Ref.make(script).uri.toString(), input: [2, 3] }]);
  });

  test('a failed call replaces the pending value with an error', async () => {
    const { space, graph } = await openScriptGraph(() => Effect.die('rate service down'));
    const functionsUpdated = graph.update.waitFor(
      ({ type }) => type === 'functionsUpdated' && graph.getFunctions({ standard: false, echo: true }).length > 0,
    );
    space.db.add(Script.make({ name: 'Rate', binding: 'FX' }));
    await functionsUpdated;

    const node = await graph.getOrCreateNode('sheet').open();
    onTestFinished(async () => {
      await node.close();
    });
    const failed = new Trigger<void>();
    node.update.on(() => {
      const value = graph.hf.getCellValue({ sheet: node.sheetId, row: 0, col: 0 });
      if (value instanceof DetailedCellError && !isPending(value)) {
        failed.wake();
      }
    });

    node.setValue({ row: 0, col: 0 }, '=FX("USD", "EUR") * 2');
    expect(isPending(graph.hf.getCellValue({ sheet: node.sheetId, row: 0, col: 0 }))).to.be.true;
    await failed.wait();
  });
});

/**
 * Opens a graph over a new space whose runtime invokes operations with `invoke`, standing in for the app's invoker:
 * a script operation over the named Script, given the call's arguments as is.
 */
const openScriptGraph = async (invoke: (op: Operation.Definition.Any, input: unknown) => Effect.Effect<unknown>) => {
  const computeRuntime: FunctionsRuntimeProvider = {
    getRuntime: () => ({
      runPromise: (effect) =>
        EffectEx.runPromise(
          effect.pipe(Effect.provideService(Operation.Service, { invoke } as unknown as Operation.OperationService)),
        ),
    }),
  };
  const testBuilder = new TestBuilder({ types: [Operation.PersistentOperation, Script.Script], computeRuntime });
  await testBuilder.open();
  onTestFinished(async () => {
    await testBuilder.close();
  });

  const space = await testBuilder.client.spaces.create();
  const registry = new ComputeGraphRegistry({ plugins: defaultPlugins, computeRuntime });
  await registry.open();
  onTestFinished(async () => {
    await registry.close();
  });

  const graph = registry.createGraph(space);
  await graph.open();
  onTestFinished(async () => {
    await graph.close();
  });

  return { space, graph };
};
