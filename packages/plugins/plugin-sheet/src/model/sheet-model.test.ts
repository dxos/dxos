//
// Copyright 2024 DXOS.org
//

import { afterEach, beforeEach, describe, expect, onTestFinished, test } from 'vitest';

import { Trigger, sleep } from '@dxos/async';
// Loads the services host that `TestBuilder` opens, or the first test spends its time limit on loading it.
import '@dxos/client/testing';
import { type CellScalarValue, addressFromA1Notation, isFormula } from '@dxos/compute-hyperformula';
import { TestBuilder, testFunctionPlugins } from '@dxos/compute-hyperformula/testing';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { log } from '@dxos/log';

import { Sheet, SheetUtil } from '#types';

import { SheetModel } from './sheet-model.ts';
import { createTestGrid } from './testing.ts';

describe('SheetModel', () => {
  let testBuilder: TestBuilder;
  beforeEach(async () => {
    testBuilder = new TestBuilder({ types: [Operation.PersistentOperation], plugins: testFunctionPlugins });
    await testBuilder.open();
  });
  afterEach(async () => {
    await testBuilder.close();
  });

  test('async function', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    // TODO(burdon): Create via factory.
    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    testBuilder.ctx.onDispose(() => model.close());

    // Trigger waits for function invocation.
    const trigger = new Trigger<CellScalarValue>();
    model.setValue(addressFromA1Notation('A1'), '=TEST(100)');
    // TODO(wittjosiah): Currently this fires twice, once for the binding loading & once for the function invocation.
    const unsubscribe = model.update.on((update) => {
      const { type } = update;
      if (type === 'valuesUpdated') {
        const value = model.getValue(addressFromA1Notation('A1'));
        value && trigger.wake(value);
      }
    });
    onTestFinished(() => unsubscribe());

    // Initial value will be null.
    const v1 = model.getValue(addressFromA1Notation('A1'));
    expect(v1).to.be.null;
    expect(graph.context.info.invocations.TEST).not.to.exist;

    // Wait until async update triggered.
    const v2 = await trigger.wait();
    expect(v2).to.eq(100);
    expect(graph.context.info.invocations.TEST).to.eq(1);
  });

  test('drop row shifts values and updates sum', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const sheet = Sheet.make({ rows: 10, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    // Column A: rows 0..2 = 123, 789, 567; row 3 = SUM(A0:A2).
    model.setValue({ col: 0, row: 0 }, 123);
    model.setValue({ col: 0, row: 1 }, 789);
    model.setValue({ col: 0, row: 2 }, 567);
    model.setValue({ col: 0, row: 3 }, '=SUM(A1:A3)');

    expect(model.getValue({ col: 0, row: 3 })).to.eq(123 + 789 + 567);

    // Delete the middle row (789).
    const rowId = sheet.rows[1];
    model.dropRow(rowId);

    // Values shift up: row 1 = 567, row 2 = SUM(123 + 567).
    expect(model.getValue({ col: 0, row: 0 })).to.eq(123);
    expect(model.getValue({ col: 0, row: 1 })).to.eq(567);
    expect(model.getValue({ col: 0, row: 2 })).to.eq(123 + 567);
  });

  test('shows cells written to the sheet outside the model', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    model.setValue(addressFromA1Notation('A2'), 'kept');
    Obj.update(sheet, (sheet) => {
      sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('A1'))] = { value: 42 };
      sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('B1'))] = {
        value: SheetUtil.mapFormulaRefsToIndices(sheet, '=A1*2'),
      };
    });
    await expect.poll(() => model.getValue(addressFromA1Notation('B1'))).toBe(84);
    expect(model.getValue(addressFromA1Notation('A2'))).toBe('kept');

    Obj.update(sheet, (sheet) => {
      delete sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('A1'))];
    });
    await expect.poll(() => model.getValue(addressFromA1Notation('B1'))).toBe(0);
  });

  test('opens over a cell whose row is not in the sheet, shows the rest, and places it and what refers to it once the row returns', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    // The graph resets every model once its functions load; past that, only the sync can place the cell.
    const functionsLoaded = graph.update.waitFor((event) => event.type === 'functionsUpdated');
    await graph.open();
    await functionsLoaded;

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    Obj.update(sheet, (sheet) => {
      sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('A1'))] = { value: 'kept' };
      sheet.cells[`${sheet.columns[0]}@unknown`] = { value: 21 };
      sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('B1'))] = {
        value: `=${sheet.columns[0]}@unknown*2`,
      };
    });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    expect(model.getValue(addressFromA1Notation('A1'))).toBe('kept');

    const row = sheet.rows.length;
    Obj.update(sheet, (sheet) => {
      sheet.rows.push('unknown');
    });
    await expect.poll(() => model.getValue({ row, col: 0 })).toBe(21);
    await expect.poll(() => model.getValue(addressFromA1Notation('B1'))).toBe(42);
  });

  test('cut and paste moves a formula in the sheet, and it computes where it lands', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    // The graph's function query settles first; its update resets the engine and drops the clipboard.
    await sleep(100);

    model.setValue(addressFromA1Notation('A1'), 1);
    model.setValue(addressFromA1Notation('B1'), '=A1*2');
    const formula = sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('B1'))].value;
    model.cut({ from: addressFromA1Notation('B1') });
    model.paste(addressFromA1Notation('C1'));
    expect(model.getValue(addressFromA1Notation('C1'))).toBe(2);
    expect(model.getValue(addressFromA1Notation('B1'))).toBe(null);
    expect(sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('B1'))]).toBeUndefined();
    expect(sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('C1'))].value).toBe(formula);

    const synced = new Trigger();
    onTestFinished(Obj.subscribe(sheet, () => synced.wake()));
    model.setValue(addressFromA1Notation('A1'), 5);
    await synced.wait();
    expect(model.getValue(addressFromA1Notation('C1'))).toBe(10);
  });

  test('a row another writer appends leaves pasted formulas and the formulas a cut moved computing', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    // The graph resets every model once its functions load, which drops the clipboard, so the test starts after.
    const functionsLoaded = graph.update.waitFor((event) => event.type === 'functionsUpdated');
    await graph.open();
    await functionsLoaded;

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    model.setValue(addressFromA1Notation('A1'), 1);
    model.setValue(addressFromA1Notation('A2'), 0);
    model.setValue(addressFromA1Notation('B1'), '=A1*2');
    model.copy({ from: addressFromA1Notation('B1') });
    model.paste(addressFromA1Notation('B2'));
    model.cut({ from: addressFromA1Notation('A1') });
    model.paste(addressFromA1Notation('C1'));

    const synced = new Trigger();
    onTestFinished(Obj.subscribe(sheet, () => synced.wake()));
    Obj.update(sheet, (sheet) => {
      sheet.rows.push('appended');
    });
    await synced.wait();
    model.setValue(addressFromA1Notation('A2'), 3);
    expect(model.getValue(addressFromA1Notation('B1'))).toBe(2);
    expect(model.getValue(addressFromA1Notation('B2'))).toBe(6);
  });

  test('a copy-paste stores the pasted formulas, and leaves the formulas that refer to the pasted cells', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    // The graph resets every model once its functions load, which drops the clipboard, so the test starts after.
    const functionsLoaded = graph.update.waitFor((event) => event.type === 'functionsUpdated');
    await graph.open();
    await functionsLoaded;

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    model.setValue(addressFromA1Notation('A1'), 1);
    model.setValue(addressFromA1Notation('A2'), 3);
    model.setValue(addressFromA1Notation('B1'), '=A1*2');
    model.setValue(addressFromA1Notation('C3'), '=A3+1');
    model.copy({ from: addressFromA1Notation('B1') });
    model.paste(addressFromA1Notation('B2'));
    model.copy({ from: addressFromA1Notation('A2') });
    model.paste(addressFromA1Notation('A3'));

    model.reset();
    model.setValue(addressFromA1Notation('A2'), 4);
    model.setValue(addressFromA1Notation('A3'), 5);
    expect(model.getValue(addressFromA1Notation('B2'))).toBe(8);
    expect(model.getValue(addressFromA1Notation('C3'))).toBe(6);
  });

  test('a cut-paste stores the formulas that refer to the cut cells as the engine rewrote them', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    // The graph resets every model once its functions load, which drops the clipboard, so the test starts after.
    const functionsLoaded = graph.update.waitFor((event) => event.type === 'functionsUpdated');
    await graph.open();
    await functionsLoaded;

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    model.setValue(addressFromA1Notation('A1'), 1);
    model.setValue(addressFromA1Notation('B1'), '=A1*2');
    model.setValue(addressFromA1Notation('D1'), '=A1+B1');
    model.setValue(addressFromA1Notation('E1'), '=$A$1+10');
    model.cut({ from: addressFromA1Notation('A1'), to: addressFromA1Notation('B1') });
    model.paste(addressFromA1Notation('A3'));

    model.reset();
    model.setValue(addressFromA1Notation('A3'), 4);
    expect(model.getValue(addressFromA1Notation('B3'))).toBe(8);
    expect(model.getValue(addressFromA1Notation('D1'))).toBe(12);
    expect(model.getValue(addressFromA1Notation('E1'))).toBe(14);
  });

  test('a paste stores what another model on the graph copied or cut, at the size it was', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    // The graph resets every model once its functions load, which drops the clipboard, so the test starts after.
    const functionsLoaded = graph.update.waitFor((event) => event.type === 'functionsUpdated');
    await graph.open();
    await functionsLoaded;

    const model = new SheetModel(graph, Sheet.make({ rows: 5, columns: 5 }));
    await model.open();
    onTestFinished(() => void model.close());
    const other = new SheetModel(graph, Sheet.make({ rows: 5, columns: 5 }));
    await other.open();
    onTestFinished(() => void other.close());

    model.copy({ from: addressFromA1Notation('A1') });
    other.setValue(addressFromA1Notation('A1'), 3);
    other.setValue(addressFromA1Notation('B1'), '=A1*2');
    other.copy({ from: addressFromA1Notation('A1'), to: addressFromA1Notation('B1') });
    model.paste(addressFromA1Notation('A2'));
    other.setValue(addressFromA1Notation('C1'), 7);
    other.cut({ from: addressFromA1Notation('C1') });
    model.paste(addressFromA1Notation('C3'));

    model.reset();
    other.reset();
    model.setValue(addressFromA1Notation('A2'), 5);
    expect(model.getValue(addressFromA1Notation('B2'))).toBe(10);
    expect(model.getValue(addressFromA1Notation('C3'))).toBe(7);
    expect(other.getValue(addressFromA1Notation('C1'))).toBe(null);
  });

  test('a cut that a later write aborts leaves its cells in place, with a second model on the sheet', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());
    const other = new SheetModel(graph, sheet);
    await other.open();
    onTestFinished(() => void other.close());
    await sleep(100);

    model.setValue(addressFromA1Notation('A1'), 7);
    model.cut({ from: addressFromA1Notation('A1') });
    Obj.update(sheet, (sheet) => {
      sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('B1'))] = { value: 9 };
    });
    await expect.poll(() => model.getValue(addressFromA1Notation('B1'))).toBe(9);
    model.paste(addressFromA1Notation('C1'));
    expect(model.getValue(addressFromA1Notation('A1'))).toBe(7);
    expect(sheet.cells[SheetUtil.addressToIndex(sheet, addressFromA1Notation('A1'))].value).toBe(7);
    expect(model.getValue(addressFromA1Notation('C1'))).toBe(null);
  });

  test('a cut cell that another writer then changes follows the sheet', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const sheet = Sheet.make({ rows: 5, columns: 5 });
    const model = new SheetModel(graph, sheet);
    await model.open();
    onTestFinished(() => void model.close());

    model.setValue(addressFromA1Notation('A1'), 'cut');
    model.cut({ from: addressFromA1Notation('A1') });
    const index = SheetUtil.addressToIndex(sheet, addressFromA1Notation('A1'));
    Obj.update(sheet, (sheet) => {
      sheet.cells[index] = { value: 'written' };
    });
    await expect.poll(() => model.getValue(addressFromA1Notation('A1'))).toBe('written');
    Obj.update(sheet, (sheet) => {
      delete sheet.cells[index];
    });
    await expect.poll(() => model.getValue(addressFromA1Notation('A1'))).toBe(null);
  });

  test('formula', async () => {
    const space = await testBuilder.client.spaces.create();
    const graph = testBuilder.registry.createGraph(space);
    await graph.open();

    const cols = 4;
    const rows = 10;
    const sheet = createTestGrid({ rows, cols });
    const model = new SheetModel(graph, sheet);
    await model.open();

    for (let col = 1; col <= cols; col++) {
      const cell = { col, row: rows };
      const text = model.getCellText(cell);
      const raw = model.getCellValue(cell);
      const value = model.getValue(cell);
      log('values', { text, raw, value });

      expect(isFormula(text)).to.be.true;
      expect(isFormula(raw)).to.be.true;
      expect(typeof value).to.eq('number');
      expect(SheetUtil.mapFormulaRefsToIndices(sheet, text as string)).to.eq(raw);
      expect(SheetUtil.mapFormulaIndicesToRefs(sheet, raw as string)).to.eq(text);
    }
  });
});
