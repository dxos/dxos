//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { type Database, Type } from '@dxos/echo';
import { SchemaBrowser, type SchemaBrowserProps, createDatabaseSource } from '@dxos/react-ui-explorer';

import { type TypeScope, useSpaceTypes } from '#hooks';

export type SpaceSchemaProps = Pick<
  SchemaBrowserProps,
  | 'classNames'
  | 'onOpen'
  | 'onSelect'
  | 'view'
  | 'onViewChange'
  | 'home'
  | 'search'
  | 'detailed'
  | 'onDetailedChange'
  | 'layer'
  | 'operations'
> & {
  db: Database.Database;
  scope?: TypeScope;
};

/** The types a space's objects may have; mounted only while shown, since they are read nowhere else. */
export const SpaceSchema = ({ db, scope, home, onSelect, ...props }: SpaceSchemaProps) => {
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
  const known = selected !== undefined && types.some((type) => Type.getTypename(type) === selected);

  return (
    <SchemaBrowser
      {...props}
      types={types}
      counts={counts}
      home={home}
      selected={known ? selected : undefined}
      onSelect={handleSelect}
    />
  );
};
