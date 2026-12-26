//
// Copyright 2024 DXOS.org
//

import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { beforeEach, describe, expect, it, test } from 'vitest';

import { DXN, Filter, Query, Type } from '@dxos/echo';
import { Format, TypeEnum } from '@dxos/echo/Format';
import { createEchoSchema } from '@dxos/echo/testing';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { invariant } from '@dxos/invariant';
import { ProjectionModel, ViewModel, createEchoChangeCallback } from '@dxos/schema';

import { Table } from '../types/index.ts';
import { TableModel, type TableModelProps } from './table-model.ts';
import { TablePresentation } from './table-presentation.ts';

describe('TablePresentation', () => {
  describe('getCells', () => {
    let registry: Registry.AtomRegistry;
    let data: any[];
    let model: any;
    let presentation: TablePresentation;

    beforeEach(async () => {
      registry = Registry.make();
      data = [
        { id: '1', title: 'A', count: 1 },
        { id: '2', title: 'B', count: 2 },
      ];

      model = createTableModel(registry, {});
      await model.open();
      model.setRows(data);
      presentation = new TablePresentation(registry, model);
    });

    it('should return cells for the visible range', () => {
      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 1, col: 2 } }, 'grid');

      // Verify that cells are returned for the range. The exact column indices depend on the projection.
      const cellKeys = Object.keys(cells);
      expect(cellKeys.length).toBeGreaterThan(0);

      // Check that values from the data are present in the cells.
      const values = Object.values(cells).map((c) => c.value);
      expect(values).toContain('A');
      expect(values).toContain('B');
    });

    it('should reflect row data changes', () => {
      // Update the row data and refresh.
      data[0].title = 'New Value';
      model.setRows(data);

      // Verify the new value through getCells.
      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 0, col: 2 } }, 'grid');
      const values = Object.values(cells).map((c) => c.value);
      expect(values).toContain('New Value');
    });

    it('should reflect new rows', () => {
      // Add a new row.
      data.push({ id: '3', title: 'C', count: 3 });
      model.setRows(data);

      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 2, col: 2 } }, 'grid');

      // Verify the new row's data.
      expect(cells['0,2']?.value).toBe('C');
      expect(cells['1,2']?.value).toBe('3');
    });

    it('should handle row modifications', () => {
      // Modify the data.
      data[0].title = 'Updated A';
      data.push({ id: '3', title: 'C', count: 3 });
      data.splice(1, 1);
      model.setRows(data);

      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 1, col: 2 } }, 'grid');

      // Verify final state.
      expect(cells['0,0']?.value).toBe('Updated A');
      expect(cells['0,1']?.value).toBe('C');
    });
  });

  describe('untrusted text', () => {
    const PAYLOAD = '<img src=x onerror="alert(1)">';

    test('is escaped in column titles, array values and select options', async () => {
      const registry = Registry.make();
      const Unsafe = Type.makeObject(DXN.make('com.example.type.unsafe', '0.1.0'))(
        Schema.Struct({
          title: Schema.String,
          labels: Schema.Array(Schema.String),
          single: Schema.String,
          multiple: Schema.Array(Schema.String),
        }),
      );
      const model = createTableModel(registry, { features: { selection: { enabled: false } } }, Unsafe);
      await model.open();

      const options = [{ id: 'option', title: PAYLOAD, color: '"><script>' }];
      const setProps = (path: string, overrides: Record<string, unknown>) => {
        const field = model.projection.getFields().find((field) => field.path === path);
        invariant(field);
        const projection = model.projection.getFieldProjection(field.id);
        model.projection.setFieldProjection({ ...projection, props: { ...projection.props, ...overrides } });
      };
      // Array fields start hidden.
      model.projection.showFieldProjection(SchemaEx.JsonProp.make('labels'));
      model.projection.showFieldProjection(SchemaEx.JsonProp.make('multiple'));
      setProps('title', { title: PAYLOAD });
      setProps('single', { format: Format.TypeFormat.SingleSelect, options });
      setProps('multiple', { type: TypeEnum.Object, format: Format.TypeFormat.MultiSelect, options });
      const rows: any[] = [{ id: '1', title: 'A', labels: [PAYLOAD], single: 'option', multiple: ['option'] }];
      model.setRows(rows);

      const presentation = new TablePresentation(registry, model);
      const range = { start: { row: 0, col: 0 }, end: { row: 0, col: 3 } };
      const html = [
        ...Object.values(presentation.getCells(range, 'frozenRowsStart')),
        ...Object.values(presentation.getCells(range, 'grid')),
      ]
        .map((cell) => cell.accessoryHtml ?? '')
        .join('');
      // The title, the array value and both selects.
      expect(html.split('&lt;img').length - 1).toBe(4);
      expect(html).not.toContain('<img');
      expect(html).not.toContain('<script');
    });
  });

  describe('pinned columns', () => {
    let registry: Registry.AtomRegistry;
    let model: TableModel;
    let presentation: TablePresentation;

    beforeEach(async () => {
      registry = Registry.make();
      model = createTableModel(registry, { features: { selection: { enabled: false }, pinColumns: 1 } });
      await model.open();
      const rows: any[] = [
        { id: '1', title: 'A', count: 1 },
        { id: '2', title: 'B', count: 2 },
      ];
      model.setRows(rows);
      presentation = new TablePresentation(registry, model);
    });

    it('renders the first data column in the frozenColsStart plane', () => {
      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 1, col: 0 } }, 'frozenColsStart');
      // Pinned field occupies plane-local column 0 (no selection column).
      expect(cells['0,0']?.value).toBe('A');
      expect(cells['0,1']?.value).toBe('B');
    });

    it('offsets the scrolling grid plane past the pinned columns', () => {
      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 1, col: 0 } }, 'grid');
      // The grid plane starts at the second field (count) since the first (title) is pinned.
      expect(cells['0,0']?.value).toBe('1');
      expect(cells['0,1']?.value).toBe('2');
    });

    it('renders the pinned column header in the fixedStartStart corner', () => {
      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }, 'fixedStartStart');
      expect(cells['0,0']?.accessoryHtml).toContain('title');
    });

    it('maps plane-local columns to field indices', () => {
      // frozenColsStart column 0 -> field 0 (pinned); grid column 0 -> field 1.
      expect(model.getFieldIndex('frozenColsStart', 0)).toBe(0);
      expect(model.getFieldIndex('frozenColsStart', 1)).toBeUndefined();
      expect(model.getFieldIndex('grid', 0)).toBe(1);
      expect(model.getFieldIndex('grid', 1)).toBe(2);
    });

    it('mutates the pinned field via its frozen-plane column', () => {
      model.updateCellData({ plane: 'frozenColsStart', col: 0, row: 0 }, () => 'Pinned');
      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }, 'frozenColsStart');
      expect(cells['0,0']?.value).toBe('Pinned');
    });

    it('keeps pinned cells read-only when data is not editable', async () => {
      const readonlyModel = createTableModel(registry, {
        features: { selection: { enabled: true, mode: 'multiple' }, dataEditable: false, pinColumns: 1 },
      });
      await readonlyModel.open();
      const rows: any[] = [{ id: '1', title: 'A', count: 1 }];
      readonlyModel.setRows(rows);
      const cells = new TablePresentation(registry, readonlyModel).getCells(
        { start: { row: 0, col: 0 }, end: { row: 0, col: 1 } },
        'frozenColsStart',
      );
      expect(cells['0,0']?.readonly).toBe('no-text-select');
      expect(cells['1,0']?.readonly).toBe('text-select');
    });

    it('ignores mutations for out-of-range columns without throwing', () => {
      expect(() => model.updateCellData({ plane: 'grid', col: 999, row: 0 }, () => 'x')).not.toThrow();
      // The pinned field is unchanged.
      const cells = presentation.getCells({ start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }, 'frozenColsStart');
      expect(cells['0,0']?.value).toBe('A');
    });
  });
});

const Test = Type.makeObject(DXN.make('com.example.type.test', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    count: Schema.Number,
  }),
);

const createTableModel = (
  registry: Registry.AtomRegistry,
  props: Partial<TableModelProps> = {},
  type: Type.AnyObj = Test,
): TableModel => {
  const schema = createEchoSchema(Type.getSchema(type));
  const view = ViewModel.make({
    query: Query.select(Filter.type(schema)),
    jsonSchema: schema.jsonSchema,
  });
  const object = Table.make({ view });
  const projection = new ProjectionModel({
    registry,
    view,
    baseSchema: schema.jsonSchema,
    change: createEchoChangeCallback(view, schema),
  });
  projection.normalizeView();
  return new TableModel({ registry, object, projection, ...props });
};
