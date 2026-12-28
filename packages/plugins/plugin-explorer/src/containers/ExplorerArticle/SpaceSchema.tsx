//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useMemo } from 'react';

import { type Database } from '@dxos/echo';

import { SchemaDiagram, type SchemaDiagramProps, createDatabaseSource } from '#components';
import { useSpaceTypes } from '#hooks';

export type SpaceSchemaProps = Pick<SchemaDiagramProps, 'classNames' | 'onOpen'> & {
  db: Database.Database;
  includeHidden?: boolean;
};

/** The types a space's objects may have; mounted only while shown, since the article's other views do not read them. */
export const SpaceSchema = ({ db, includeHidden, ...props }: SpaceSchemaProps) => {
  const types = useSpaceTypes(db, { includeHidden });
  const source = useMemo(() => createDatabaseSource(db, types), [db, types]);
  const counts = useAtomValue(source.counts);
  return <SchemaDiagram {...props} types={types} counts={counts} />;
};
