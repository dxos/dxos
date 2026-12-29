//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useEffect, useMemo, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import { type Database, Type } from '@dxos/echo';
import * as Layout from '@dxos/react-ui/Layout';

import {
  OperationList,
  SchemaDiagram,
  type SchemaDiagramProps,
  createDatabaseSource,
  getTypeOperations,
  shortTypename,
} from '#components';
import { type TypeScope, useSpaceTypes } from '#hooks';

export type SpaceSchemaProps = Pick<SchemaDiagramProps, 'classNames' | 'onOpen' | 'view' | 'onViewChange' | 'home'> & {
  db: Database.Database;
  scope?: TypeScope;
};

/**
 * The types a space's objects may have, and beside them the operations of the type that is chosen; mounted only while
 * shown, since the article's other views do not read them.
 */
export const SpaceSchema = ({ db, scope, classNames, home, ...props }: SpaceSchemaProps) => {
  const types = useSpaceTypes(db, { scope });
  const source = useMemo(() => createDatabaseSource(db, types), [db, types]);
  const counts = useAtomValue(source.counts);
  const [selected, setSelected] = useState<string>();
  // Home shows the whole diagram, with no type chosen.
  useEffect(() => setSelected(undefined), [home]);

  const handlers = Hooks.useCapabilities(Capabilities.OperationHandler);
  const operations = useMemo(
    () =>
      selected
        ? getTypeOperations(
            selected,
            handlers.flatMap((set) => set.definitions()),
          )
        : [],
    [selected, handlers],
  );
  const type = selected ? types.find((type) => Type.getTypename(type) === selected) : undefined;

  // One grid with or without the column, so that choosing a type does not mount the diagram again.
  return (
    <Layout.Grid cols={type ? ['fill', '20rem'] : ['fill']} classNames={[classNames, 'divide-x divide-separator']}>
      <SchemaDiagram
        {...props}
        classNames='h-full'
        types={types}
        counts={counts}
        home={home}
        selected={type && selected}
        onSelect={setSelected}
      />
      {type && selected && <OperationList title={shortTypename(selected)} operations={operations} />}
    </Layout.Grid>
  );
};
