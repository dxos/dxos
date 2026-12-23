//
// Copyright 2024 DXOS.org
//

import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { DXN, Filter, JsonSchema, Obj, Query, Type } from '@dxos/echo';
import { createEchoSchema } from '@dxos/echo/testing';
import { invariant } from '@dxos/invariant';
import { LocalBackend, MemoryBackend, ViewState } from '@dxos/react-ui-attention';
import { ProjectionModel, ViewModel, createDirectChangeCallback } from '@dxos/schema';

import { Table } from '../types/index.ts';
import {
  TableModel,
  type TableModelProps,
  createDirectChangeCallback as createTableDirectChangeCallback,
} from './table-model.ts';

// TODO(burdon): Tests are disabled in project.json since they bring in plugin deps.
//  Restore once factored out into react-ui-table.

describe('TableModel', () => {
  let updateCount = 0;
  let model: any;
  let registry: Registry.AtomRegistry;

  beforeEach(async () => {
    updateCount = 0;
    registry = Registry.make();
    model = createTableModel(registry, {
      onCellUpdate: () => updateCount++,
    });
    await model.open();
    model.setRows([
      { id: '1', title: 'Test', completed: false },
      { id: '2', title: 'Test 2', completed: true },
      { id: '3', title: 'Test 3', completed: false },
    ]);
  });

  afterEach(async () => {
    await model.close();
  });

  describe('methods', () => {
    test('should pin a row', () => {
      model.pinRow(1, 'top');
      expect(model.pinnedRows.top).toContain(1);
    });

    test('should unpin a row', () => {
      model.pinRow(1, 'top');
      model.unpinRow(1);
      expect(model.pinnedRows.top).not.toContain(1);
    });

    test('should toggle row selection', () => {
      model.selection.toggleSelectionForRowIndex(2);
      expect(model.selection.hasSelection).toBe(true);
    });

    test('should deselect a row', () => {
      model.selection.toggleSelectionForRowIndex(2);
      model.selection.toggleSelectionForRowIndex(2);
      expect(model.selection.hasSelection).toBe(false);
    });

    test('should bulk select rows', () => {
      model.selection.setSelection('all');
      expect(model.selection.allRowsSelected).toBe(true);
      model.selection.setSelection('none');
      expect(model.selection.hasSelection).toBe(false);
    });
  });

  describe('reactivity', () => {
    test('rows should update when setRows is called', () => {
      model.setRows([{ id: '4', title: 'Test 4', completed: false }]);
      expect(model.getRows()).toHaveLength(1);
      expect(model.getRows()[0].id).toBe('4');

      model.setRows([
        { id: '5', title: 'Test 5', completed: false },
        { id: '6', title: 'Test 6', completed: true },
      ]);
      expect(model.getRows()).toHaveLength(2);
      expect(model.getRows()[0].id).toBe('5');
      expect(model.getRows()[1].id).toBe('6');
    });

    test('selection should update when toggled', () => {
      model.selection.toggleSelectionForRowIndex(0);
      expect(model.selection.hasSelection).toBe(true);
      expect(model.selection.selection.size).toBe(1);

      model.selection.toggleSelectionForRowIndex(0);
      expect(model.selection.hasSelection).toBe(false);
      expect(model.selection.selection.size).toBe(0);
    });

    test('derived atoms should reflect current state', () => {
      // Set initial rows.
      model.setRows([
        { id: '1', title: 'Zebra', completed: false },
        { id: '2', title: 'Apple', completed: true },
        { id: '3', title: 'Mango', completed: false },
      ]);

      // Verify rows are accessible.
      const rows = model.getRows();
      expect(rows).toHaveLength(3);
      expect(rows[0].id).toBeDefined();
    });
  });
});

describe('TableModel cell writes', () => {
  const setup = async (props: Partial<TableModelProps> = {}) => {
    const registry = Registry.make();
    const model = createTableModel(registry, {
      features: { selection: { enabled: false }, pinColumns: 1 },
      onInsertRow: () => 'draft',
      ...props,
    });
    await model.open();
    const rows: any[] = [
      { id: '1', title: 'A', completed: false },
      { id: '2', title: 'B', completed: false },
    ];
    model.setRows(rows);
    return { model, rows };
  };

  test.for([
    { plane: 'frozenRowsStart', col: 0, row: 0 },
    { plane: 'fixedStartStart', col: 0, row: 0 },
  ] as const)('a header cell in $plane neither reads nor writes a row', async (cell) => {
    const { model, rows } = await setup();
    expect(model.getCellData(cell)).toBeUndefined();
    model.setCellData(cell, undefined);
    model.updateCellData(cell, () => true);
    await expect(model.validateCellData(cell, 'X')).resolves.toMatchObject({ valid: false });
    expect(rows).toEqual([
      { id: '1', title: 'A', completed: false },
      { id: '2', title: 'B', completed: false },
    ]);
  });

  test('a draft cell writes to the draft row, in a pinned column and through a switch', async () => {
    const { model, rows } = await setup();
    model.insertRow();
    expect(model.getDraftRowCount()).toBe(1);

    const title = { plane: 'fixedEndStart', col: 0, row: 0 } as const;
    expect(model.isDraftCell(title)).toBe(true);
    model.setCellData(title, 'Draft');
    expect(model.getCellData(title)).toBe('Draft');
    model.updateCellData({ plane: 'frozenRowsEnd', col: 0, row: 0 }, (value) => !value);

    expect(model.getDraftRows()[0].data).toMatchObject({ title: 'Draft', completed: true });
    expect(rows[0]).toEqual({ id: '1', title: 'A', completed: false });
  });

  test('a sorted table validates the row that it displays', async () => {
    const { model } = await setup();
    // A second type whose title takes one value only, so that the result tells which row was validated.
    const Strict = Type.makeObject(DXN.make('com.example.type.strict', '0.1.0'))(
      Schema.Struct({ title: Schema.Literal('B'), completed: Schema.Boolean }),
    );
    const rows: any[] = [
      Obj.make(Test, { title: 'A', completed: false }),
      Obj.make(Strict, { title: 'B', completed: false }),
    ];
    model.setRows(rows);
    const title = model.projection.getFields().find((field) => field.path === 'title');
    invariant(title);
    model.setSort(title.id, 'desc');
    expect(model.getRowAt(0)).toMatchObject({ title: 'B' });

    await expect(model.validateCellData({ plane: 'frozenColsStart', col: 0, row: 0 }, 'Z')).resolves.toMatchObject({
      valid: false,
    });
    await expect(model.validateCellData({ plane: 'frozenColsStart', col: 0, row: 1 }, 'Z')).resolves.toEqual({
      valid: true,
    });
  });
});

describe('TableModel sort view state', () => {
  // Share `storage` (and the table object) across instances; a fresh registry/manager/model
  // simulates a reload, proving the sort is externalized to the `local` view state keyed by the
  // table URI rather than held per-model.
  const disposables: LocalBackend[] = [];
  afterEach(() => {
    disposables.splice(0).forEach((backend) => backend.dispose());
  });

  test('column sort persists to the local view state and is restored after reload', async () => {
    const storage = fakeStorage();
    const schema = createEchoSchema(Type.getSchema(Test));
    const view = ViewModel.make({ query: Query.select(Filter.type(schema)), jsonSchema: schema.jsonSchema });
    const object = Table.make({ view });

    // Each reopen builds a fresh registry/manager/projection over the SAME table object (and its view),
    // so it exercises a real reload rather than reusing projection state across instances.
    const reopen = async (): Promise<TableModel> => {
      const registry = Registry.make();
      const local = new LocalBackend({ registry, storage });
      disposables.push(local);
      const viewState = new ViewState.Manager({ registry, backends: { memory: new MemoryBackend(), local } });
      const projection = new ProjectionModel({
        registry,
        view,
        baseSchema: schema.jsonSchema,
        change: createDirectChangeCallback(view.projection, JsonSchema.toJsonSchema(Type.getSchema(schema))),
      });
      projection.normalizeView();
      const model = new TableModel({
        registry,
        object,
        projection,
        viewState,
        change: createTableDirectChangeCallback(object),
      });
      await model.open();
      return model;
    };

    const first = await reopen();
    const titleFieldId = first.projection.getFields().find((field) => field.path === 'title')!.id;
    first.setSort(titleFieldId, 'asc');
    expect(first.getSorting()).toEqual({ fieldId: titleFieldId, direction: 'asc' });
    expect(JSON.parse(storage.getItem(`dxos:view-state:table-sort:${first.id}`)!)).toEqual({
      fieldId: titleFieldId,
      direction: 'asc',
    });
    await first.close();

    // Reload: fresh registry/manager/projection over the same storage + table object.
    const second = await reopen();
    expect(second.getSorting()).toEqual({ fieldId: titleFieldId, direction: 'asc' });

    second.clearSort();
    expect(second.getSorting()).toBeUndefined();
    await second.close();

    // The cleared sort is also persisted: a further reload reads no sort.
    const third = await reopen();
    expect(third.getSorting()).toBeUndefined();
    await third.close();
  });
});

// Minimal in-memory Storage stand-in (no real localStorage in the test runner).
const fakeStorage = (): Storage => {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
};

const Test = Type.makeObject(DXN.make('com.example.type.test', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    completed: Schema.Boolean,
  }),
);

const createTableInputs = (registry: Registry.AtomRegistry): { object: Table.Table; projection: ProjectionModel } => {
  const schema = createEchoSchema(Type.getSchema(Test));
  const view = ViewModel.make({
    query: Query.select(Filter.type(schema)),
    jsonSchema: schema.jsonSchema,
  });
  const object = Table.make({ view });
  const projection = new ProjectionModel({
    registry,
    view,
    baseSchema: schema.jsonSchema,
    change: createDirectChangeCallback(view.projection, JsonSchema.toJsonSchema(Type.getSchema(schema))),
  });
  projection.normalizeView();
  return { object, projection };
};

const createTableModel = (registry: Registry.AtomRegistry, props: Partial<TableModelProps> = {}): TableModel => {
  const { object, projection } = createTableInputs(registry);
  return new TableModel({
    registry,
    object,
    projection,
    change: createTableDirectChangeCallback(object),
    ...props,
  });
};
