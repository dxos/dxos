//
// Copyright 2024 DXOS.org
//

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { Trigger } from '@dxos/async';
// Loads the services host that `TestBuilder` opens, or the first test spends its time limit on loading it.
import '@dxos/client/testing';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Obj } from '@dxos/echo';
import { type CellValue } from '@dxos/vendor-hyperformula';
import { DetailedCellError } from '@dxos/vendor-hyperformula';

import { TestBuilder } from './testing/index.ts';

describe('ComputeGraph', () => {
  let testBuilder: TestBuilder;
  beforeEach(async () => {
    testBuilder = new TestBuilder({ types: [Operation.PersistentOperation, Script.Script] });
    await testBuilder.open();
  });
  afterEach(async () => {
    await testBuilder.close();
  });

  test('map functions', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    // Create script.
    const trigger = new Trigger();
    graph.update.once(() => trigger.wake());
    const functionObject = space.db.add(
      Obj.make(Operation.PersistentOperation, { [Obj.Meta]: { version: '0.0.1' }, name: 'test', binding: 'TEST' }),
    );
    await trigger.wait();
    const functions = graph.getFunctions({ echo: true });
    expect(functions).to.toHaveLength(1);

    const id = graph.mapFunctionBindingToId('TEST()');
    expect(id).to.eq(`${Obj.getURI(functionObject)}()`);

    const restored = graph.mapFunctionBindingFromId(id);
    expect(restored).to.eq('TEST()');
  });

  test('map functions roundtrip with args', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const trigger = new Trigger();
    graph.update.once(() => trigger.wake());
    space.db.add(
      Obj.make(Operation.PersistentOperation, {
        [Obj.Meta]: { version: '0.0.1' },
        name: 'forex',
        binding: 'FOREX',
      }),
    );
    await trigger.wait();

    const stored = graph.mapFunctionBindingToId('=FOREX(C6,C7)');
    expect(stored).to.include('echo://');
    expect(stored).not.to.include('FOREX');

    const restored = graph.mapFunctionBindingFromId(stored);
    expect(restored).to.eq('=FOREX(C6,C7)');
  });

  test('maps a formula from the engine back to the form it was written in', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const trigger = new Trigger();
    graph.update.once(() => trigger.wake());
    space.db.add(
      Obj.make(Operation.PersistentOperation, { [Obj.Meta]: { version: '0.0.1' }, name: 'test', binding: 'TEST' }),
    );
    await trigger.wait();

    for (const formula of ['=TEST()', '=TEST(A1, 2)', '=SUM(A1:A3)', '=DX("OTHER", A1)']) {
      expect(graph.mapFormulaFromNative(graph.mapFormulaToNative(formula))).to.eq(formula);
    }
    expect(graph.mapFormulaFromNative('=DX("TEST",A1,2)')).to.eq('=TEST(A1,2)');
  });

  test('maps calls nested in other calls, and leaves names in strings', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const loaded = graph.update.waitFor(() => graph.getFunctions({ standard: false, echo: true }).length === 2);
    const fx = space.db.add(Script.make({ name: 'Forex', binding: 'FX' }));
    const test = space.db.add(
      Obj.make(Operation.PersistentOperation, { [Obj.Meta]: { version: '0.0.1' }, name: 'test', binding: 'TEST' }),
    );
    await loaded;

    const formula = '=ROUND(B2*FX("USD","EUR"),2)+TEST(FX(), "FX(")';
    expect(graph.mapFormulaToNative(formula)).to.eq('=ROUND(B2*DX("FX", "USD","EUR"),2)+DX("TEST", DX("FX"), "FX(")');
    expect(graph.mapFormulaFromNative(graph.mapFormulaToNative(formula))).to.eq(formula);

    const stored = graph.mapFunctionBindingToId(formula);
    expect(stored).to.eq(`=ROUND(B2*${Obj.getURI(fx)}("USD","EUR"),2)+${Obj.getURI(test)}(${Obj.getURI(fx)}(), "FX(")`);
    expect(graph.mapFunctionBindingFromId(stored)).to.eq(formula);
  });

  test('a name a built-in function has is not a binding', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const loaded = graph.update.waitFor(() => graph.getFunctions({ standard: false, echo: true }).length === 1);
    space.db.add(Script.make({ name: 'Sum', binding: 'SUM' }));
    await loaded;

    expect(graph.mapFormulaToNative('=SUM(A1:A3)')).to.eq('=SUM(A1:A3)');
    expect(graph.mapFunctionBindingToId('=SUM(A1:A3)')).to.eq('=SUM(A1:A3)');
  });

  test('map functions unknown binding returns undefined', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const result = graph.mapFunctionBindingFromId(
      '=echo://BM3FSHFOMJCHCG5QW7JTVKGYABD2GAA7G/01ABCDEF01ABCDEF01ABCDEF01(A1,B1)',
    );
    expect(result).to.be.undefined;
  });

  test('cross-node references', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);

    // Create nodes.
    const node1 = await graph.getOrCreateNode('node-1').open();
    const node2 = await graph.getOrCreateNode('node-2').open();
    expect(graph.hf.getSheetNames()).to.toHaveLength(2);

    {
      node1.graph.hf.setCellContents({ sheet: node1.sheetId, row: 0, col: 0 }, [[100, 200, 300, '=SUM(A1:C1)']]);
      node2.graph.hf.setCellContents({ sheet: node2.sheetId, row: 0, col: 0 }, "='node-1'!D1");
      const value1 = node1.graph.hf.getCellValue({
        sheet: node1.sheetId,
        col: 3,
        row: 0,
      });
      const value2 = node2.graph.hf.getCellValue({
        sheet: node2.sheetId,
        col: 0,
        row: 0,
      });
      expect(value1).to.eq(value2);
    }

    // Get updated event.
    const trigger = new Trigger<CellValue>();
    node2.update.on(({ change }) => {
      const value = node2.graph.hf.getCellValue({
        sheet: node2.sheetId,
        col: 0,
        row: 0,
      });
      expect(value).to.eq(change?.newValue);
      trigger.wake(value);
    });

    {
      node1.graph.hf.setCellContents({ sheet: node1.sheetId, row: 0, col: 0 }, 400);
      const value1 = node1.graph.hf.getCellValue({
        sheet: node1.sheetId,
        col: 3,
        row: 0,
      });
      const value2 = await trigger.wait();
      expect(value1).to.eq(value2);
    }
  });

  // TODO(burdon): Dynamically load node/model based on dependencies.
  //  - Create dependency then close model.
  test('dynamic loading', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);

    const node1 = await graph.getOrCreateNode('node-1').open();
    node1.graph.hf.setCellContents({ sheet: node1.sheetId, row: 0, col: 0 }, "='node-2'!A1");
    const value1 = node1.graph.hf.getCellValue({
      sheet: node1.sheetId,
      col: 0,
      row: 0,
    });
    expect(value1).to.be.instanceof(DetailedCellError);
    expect((value1 as DetailedCellError).type).to.eq('REF');
  });
});
