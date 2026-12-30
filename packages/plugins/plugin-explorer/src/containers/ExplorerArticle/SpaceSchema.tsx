//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { type Database, Type } from '@dxos/echo';
import {
  SchemaBrowser,
  type SchemaBrowserProps,
  createDatabaseSource,
  getTypeOperations,
  shortTypename,
} from '@dxos/react-ui-explorer';
import * as Layout from '@dxos/react-ui/Layout';

import { OperationList } from '#components';
import { type TypeScope, useSpaceTypes } from '#hooks';

export type SpaceSchemaProps = Pick<
  SchemaBrowserProps,
  'classNames' | 'onOpen' | 'onSelect' | 'view' | 'onViewChange' | 'home' | 'search' | 'detailed' | 'onDetailedChange'
> & {
  db: Database.Database;
  scope?: TypeScope;
};

/**
 * The types a space's objects may have, and beside them the operations of the type that is chosen; mounted only while
 * shown, since the article's other views do not read them.
 */
export const SpaceSchema = ({ db, scope, classNames, home, onSelect, ...props }: SpaceSchemaProps) => {
  const types = useSpaceTypes(db, { scope });
  const source = useMemo(() => createDatabaseSource(db, types), [db, types]);
  const counts = useAtomValue(source.counts);
  const [selected, setSelected] = useState<string>();
  // Home shows the whole diagram, with no type chosen.
  useEffect(() => setSelected(undefined), [home]);

  const handleSelect = useCallback(
    (typename: string) => {
      setSelected(typename);
      onSelect?.(typename);
    },
    [onSelect],
  );

  const manager = PluginManagerProvider.usePluginManager();
  const handlers = useAtomValue(manager.capabilities.atomByModule(Capabilities.OperationHandler));
  const plugins = useAtomValue(manager.plugins);
  const operations = useMemo(
    () =>
      selected
        ? getTypeOperations(
            selected,
            Object.entries(handlers).flatMap(([moduleId, sets]) => {
              const profile = plugins.find((plugin) => plugin.modules.some((module) => module.id === moduleId))?.meta
                .profile;
              const plugin = profile?.name ?? profile?.key;
              return sets.flatMap((set) => set.definitions().map((definition) => ({ ...definition, plugin })));
            }),
          )
        : [],
    [selected, handlers, plugins],
  );
  const type = selected ? types.find((type) => Type.getTypename(type) === selected) : undefined;

  // One grid with or without the column, so that choosing a type does not mount the diagram again.
  return (
    <Layout.Grid cols={type ? ['fill', '20rem'] : ['fill']} classNames={[classNames, 'divide-x divide-separator']}>
      <SchemaBrowser
        {...props}
        classNames='h-full'
        types={types}
        counts={counts}
        home={home}
        selected={type && selected}
        onSelect={handleSelect}
      />
      {type && selected && <OperationList title={shortTypename(selected)} operations={operations} />}
    </Layout.Grid>
  );
};
