//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { canNavigateToSubject, openObject } from '@dxos/app-toolkit/Hooks';
import { type Database, type Entity } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';

import { ColumnBrowser, type ColumnBrowserProps, createDatabaseSource } from '#components';
import { type TypeScope, useSpaceTypes } from '#hooks';

export type SpaceBrowserProps = Pick<ColumnBrowserProps, 'classNames' | 'typename'> & {
  db: Database.Database;
  scope?: TypeScope;
};

/** The objects of a space in columns; mounted only while shown, since it has queries of its own. */
export const SpaceBrowser = ({ db, scope, ...props }: SpaceBrowserProps) => {
  const types = useSpaceTypes(db, { scope });
  const source = useMemo(() => createDatabaseSource(db, types), [db, types]);
  const { invoke } = Hooks.useOperationInvoker();
  const handleOpen = useCallback(
    (entity: Entity.Unknown) => {
      if (canNavigateToSubject(entity)) {
        void EffectEx.runPromise(openObject(entity, invoke, {}));
      }
    },
    [invoke],
  );
  return <ColumnBrowser {...props} source={source} canOpen={canNavigateToSubject} onOpen={handleOpen} />;
};
