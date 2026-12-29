//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { useMemo } from 'react';

import { type Database } from '@dxos/echo';

import { SchemaDiagram, type SchemaDiagramProps, createDatabaseSource } from '#components';
import { type TypeScope, useSpaceTypes } from '#hooks';

export type SpaceSchemaProps = Pick<SchemaDiagramProps, 'classNames' | 'onOpen' | 'view' | 'onViewChange'> & {
  db: Database.Database;
  scope?: TypeScope;
};

/** The types a space's objects may have; mounted only while shown, since the article's other views do not read them. */
export const SpaceSchema = ({ db, scope, ...props }: SpaceSchemaProps) => {
  const types = useSpaceTypes(db, { scope });
  const source = useMemo(() => createDatabaseSource(db, types), [db, types]);
  const counts = useAtomValue(source.counts);
  return <SchemaDiagram {...props} types={types} counts={counts} />;
};
