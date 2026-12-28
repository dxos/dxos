//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Database } from '@dxos/echo';

import { ColumnBrowser, type ColumnBrowserProps, createDatabaseSource } from '#components';
import { useSpaceTypes } from '#hooks';

export type SpaceBrowserProps = Pick<ColumnBrowserProps, 'classNames' | 'typename'> & {
  db: Database.Database;
  includeHidden?: boolean;
};

/** The objects of a space in columns; mounted only while shown, since it has queries of its own. */
export const SpaceBrowser = ({ db, includeHidden, ...props }: SpaceBrowserProps) => {
  const types = useSpaceTypes(db, { includeHidden });
  const source = useMemo(() => createDatabaseSource(db, types), [db, types]);
  return <ColumnBrowser {...props} source={source} />;
};
