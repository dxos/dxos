//
// Copyright 2023 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as ToolkitQuery from '@dxos/app-toolkit/Query';
import { EID, Filter, Obj, Query, type QueryAST, Ref, Scope, Tag, Type, type View } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { ViewEditor as NaturalViewEditor } from '@dxos/react-ui-form';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { ViewModel } from '@dxos/schema';

import { SpaceOperation } from '#types';

export type ViewEditorProps = { view: View.View };

export const ViewEditor = ({ view }: ViewEditorProps) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const db = Obj.getDatabase(view);
  const readonly = ToolkitHooks.useReadOnly();
  const [type, setType] = useState<Type.AnyEntity>();
  const tags = useQuery(db, Filter.type(Tag.Tag));
  const types = ToolkitHooks.useTypeOptions({
    db,
    annotation: {
      location: ['database', 'runtime'],
      kind: ['user'],
    },
  });

  const [query] = useObject(view, 'query');
  UiHooks.useAsyncEffect(
    async ({ signal }) => {
      if (!query || !db) {
        return;
      }

      const foundType = await ToolkitQuery.resolveSchemaWithRegistry(db, query.ast);
      // The query can change while its type resolves.
      if (!signal.aborted) {
        setType(() => foundType);
      }
    },
    [db, query],
  );

  const handleQueryChanged = useCallback(
    async (newQuery: QueryAST.Query, target?: EID.EID) => {
      if (!view || !db) {
        return;
      }

      const queue = target;
      const query = queue ? Query.fromAst(newQuery).from([Scope.feed(queue)]) : Query.fromAst(newQuery);
      Obj.update(view, (view) => {
        view.query.ast = query.ast as Obj.Mutable<typeof query.ast>;
      });
      const newType = await ToolkitQuery.resolveSchemaWithRegistry(db, query.ast);
      if (!newType) {
        setType(undefined);
        return;
      }

      const newView = ViewModel.make({
        query,
        jsonSchema: newType.jsonSchema,
      });
      Obj.update(view, (view) => {
        view.projection = Obj.getSnapshot(newView).projection as Obj.Mutable<typeof view.projection>;
      });

      setType(() => newType);
    },
    [view, type],
  );

  const handleDelete = useCallback(
    (fieldId: string) => {
      void invokePromise(SpaceOperation.DeleteField, { view: Ref.make(view), fieldId });
    },
    [invokePromise, view],
  );

  // A view of no single type (of a tag alone, say) still has a query to edit.
  if (!db) {
    return null;
  }

  return (
    <NaturalViewEditor
      registry={db.graph.registry}
      type={type}
      view={view}
      mode='tag'
      db={db}
      tags={tags}
      types={types}
      readonly={readonly}
      onQueryChanged={readonly ? undefined : handleQueryChanged}
      onDelete={type && Type.getDatabase(type) != null ? handleDelete : undefined}
    />
  );
};

ViewEditor.displayName = 'ViewEditor';
