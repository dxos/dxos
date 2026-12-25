//
// Copyright 2025 DXOS.org
//

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';
import React, { useCallback, useMemo, useRef, useState } from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as ToolkitQuery from '@dxos/app-toolkit/Query';
import { EID, Filter, JsonSchema, Obj, Query, type QueryAST, Ref, Scope, Tag, type Type } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { Form, ViewEditor } from '@dxos/react-ui-form';
import { OrderedList } from '@dxos/react-ui-list';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as SystemButton from '@dxos/react-ui/SystemButton';
import { type ProjectionModel, ViewModel } from '@dxos/schema';
import { Pipeline } from '@dxos/types';
import { arrayMove } from '@dxos/util';

import { removeColumn } from '#components';

import { PipelineNamespace } from '../../namespace.ts';

const ColumnFormSchema = Pipeline.Column.mapFields((fields) => Struct.pick(fields, ['name'])).mapFields(
  Struct.map(Schema.mutableKey),
);

export type PipelinePropertiesProps = AppSurface.ObjectPropertiesProps<Pipeline.Pipeline>;

/**
 * Supports editing the pipeline view.
 */
export const PipelineProperties = ({ subject: pipeline }: PipelinePropertiesProps) => {
  const { t } = Hooks.useTranslation(PipelineNamespace.key);
  const db = Obj.getDatabase(pipeline);
  const [expandedId, setExpandedId] = useState<string>();
  const [columns, updateColumns] = useObject(pipeline, 'columns');
  const column = useMemo(() => columns.find((column) => column.view.uri === expandedId), [columns, expandedId]);
  const [view, updateView] = useObject(column?.view);
  const [type, setType] = useState<Type.AnyEntity>();
  const projectionRef = useRef<ProjectionModel>(null);
  const tags = useQuery(db, Filter.type(Tag.Tag));
  const types = ToolkitHooks.useTypeOptions({
    db,
    annotation: {
      location: ['database', 'runtime'],
      kind: ['user'],
    },
  });

  Hooks.useAsyncEffect(async () => {
    if (!view?.query || !db) {
      return;
    }

    const foundType = await ToolkitQuery.resolveSchemaWithRegistry(db, view.query.ast);
    if (foundType && foundType !== type) {
      setType(() => foundType);
    }
  }, [db, view, type]);

  const handleMove = useCallback(
    (fromIndex: number, toIndex: number) =>
      updateColumns((columns) => {
        arrayMove(columns, fromIndex, toIndex);
      }),
    [updateColumns],
  );

  const handleQueryChanged = useCallback(
    async (newQuery: QueryAST.Query, target?: EID.EID) => {
      if (!view || !db) {
        return;
      }

      const queue = target;
      const query = queue ? Query.fromAst(newQuery).from([Scope.feed(String(queue))]) : Query.fromAst(newQuery);
      updateView((view) => {
        view.query.ast = query.ast as Obj.Mutable<typeof query.ast>;
      });
      const newType = await ToolkitQuery.resolveSchemaWithRegistry(db, query.ast);
      if (!newType) {
        return;
      }

      const newView = ViewModel.make({
        query,
        jsonSchema: newType.jsonSchema,
      });
      updateView((view) => {
        view.projection = Obj.getSnapshot(newView).projection as Obj.Mutable<typeof view.projection>;
      });

      setType(() => newType);
    },
    [db, view, updateView, type],
  );

  const handleColumnValuesChanged = useCallback(
    (column: Pipeline.Column) =>
      (newValues: { name?: string }, { changed }: { changed: Record<SchemaEx.JsonPath, boolean> }) => {
        if (changed['name' as SchemaEx.JsonPath]) {
          const columnIndex = columns.findIndex((c) => c === column);
          if (columnIndex === -1) {
            return;
          }
          updateColumns((cols) => {
            cols[columnIndex].name = newValues.name ?? '';
          });
        }
      },
    [columns, updateColumns],
  );

  const handleDelete = useCallback(
    async (column: Pipeline.Column) => {
      if (column.view.uri === expandedId) {
        setExpandedId(undefined);
      }

      const viewToRemove = await column.view.load();
      let removed = false;
      updateColumns((columns) => {
        removed = removeColumn(columns, column.view.uri);
      });
      if (removed) {
        db?.remove(viewToRemove);
      }
    },
    [expandedId, updateColumns, db],
  );

  const handleAdd = useCallback(() => {
    if (!db) {
      return;
    }

    const newView = db.add(
      ViewModel.make({
        query: Query.select(Filter.nothing()),
        jsonSchema: JsonSchema.toJsonSchema(Schema.Struct({})),
      }),
    );

    updateColumns((columns) => {
      columns.push({
        name: '',
        // Type assertion needed due to QueryAST type variance.
        view: Ref.make(newView) as (typeof columns)[number]['view'],
        order: [],
      });
    });
    setExpandedId(newView.id);
  }, [db, updateColumns]);

  return (
    <Form.FieldSet
      label={t('columns.label')}
      actions={<SystemButton.Add label={t('add-column.label')} onClick={handleAdd} />}
    >
      <OrderedList.Root<Pipeline.Column>
        items={columns}
        getId={(column) => column.view.uri}
        getLabel={(column) => column.name || t('untitled-column.title')}
        onMove={handleMove}
      >
        {({ items }) => (
          <OrderedList.Viewport>
            <OrderedList.Content>
              {items.map((column) => (
                <OrderedList.Item
                  key={column.view.uri}
                  id={column.view.uri}
                  open={expandedId === column.view.uri}
                  onOpenChange={(open) => setExpandedId(open ? column.view.uri : undefined)}
                >
                  <OrderedList.DragHandle />
                  <OrderedList.ItemText />
                  <SystemButton.Remove
                    label={t('delete-column.label')}
                    onClick={() => handleDelete(column)}
                    data-testid='column.delete'
                  />
                  {column.view.target && (
                    <OrderedList.Detail>
                      <Form.Root
                        schema={ColumnFormSchema}
                        values={column}
                        onValuesChanged={handleColumnValuesChanged(column)}
                      >
                        <Form.Content>
                          <Form.Fields />
                        </Form.Content>
                      </Form.Root>
                      <ViewEditor
                        ref={projectionRef}
                        mode='tag'
                        readonly
                        type={type}
                        view={column.view.target}
                        registry={db?.graph.registry}
                        db={db}
                        tags={tags}
                        types={types}
                        onQueryChanged={handleQueryChanged}
                      />
                    </OrderedList.Detail>
                  )}
                </OrderedList.Item>
              ))}
            </OrderedList.Content>
          </OrderedList.Viewport>
        )}
      </OrderedList.Root>
    </Form.FieldSet>
  );
};

PipelineProperties.displayName = 'PipelineProperties';
