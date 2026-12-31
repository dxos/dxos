//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import React, { useCallback, useContext, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { canNavigateToSubject, openObject } from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as TypeOptions from '@dxos/app-toolkit/TypeOptions';
import { type Database, type Entity, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';
import { ObjectBrowser, type ObjectBrowserProps, createDatabaseSource } from '@dxos/react-ui-explorer';

import { type TypeScope, useSpaceTypes } from '#hooks';

export type SpaceBrowserProps = Pick<
  ObjectBrowserProps,
  'classNames' | 'layout' | 'typename' | 'state' | 'onStateChange'
> & {
  db: Database.Database;
  scope?: TypeScope;
};

/** The opened rows a space keeps the ids of, each of which is read whenever its type is listed. */
const MAX_OPENED = 50;

/** Whether an object opens as a place of its own: one of a type a person makes, stored in the space or mounted into it. */
const canOpen = (entity: Entity.Unknown): entity is Obj.Unknown =>
  Obj.isObject(entity) && !!Obj.getTypename(entity) && TypeOptions.isUserObject(entity);

/** The objects of a space in columns; mounted only while shown, since it has queries of its own. */
export const SpaceBrowser = ({ db, scope, ...props }: SpaceBrowserProps) => {
  const types = useSpaceTypes(db, { scope });
  const source = useMemo(() => createDatabaseSource(db, types), [db, types]);
  const { invoke } = Hooks.useOperationInvoker();
  const registry = useContext(RegistryContext);
  const handleOpen = useCallback(
    (entity: Entity.Unknown) => {
      if (canNavigateToSubject(entity)) {
        void EffectEx.runPromise(openObject(entity, invoke, {}));
      } else if (canOpen(entity)) {
        // A row of a mount is no object of the database, so the database subtree is told to read it.
        const opened = SpaceCapabilities.openedObjects(db.spaceId);
        const type = Obj.getTypeURI(entity);
        const others = registry.get(opened).objects.filter(({ id }) => id !== entity.id);
        registry.set(opened, { objects: [...others, { id: entity.id, type }].slice(-MAX_OPENED) });
        const path = GraphPath.getObjectPath(db.spaceId, GraphPath.getTypeSlugFromUri(type), entity.id);
        void EffectEx.runPromise(invoke(LayoutOperation.Open, { subject: [path], disposition: 'add' }));
      }
    },
    [db, invoke, registry],
  );
  return <ObjectBrowser {...props} source={source} canOpen={canOpen} onOpen={handleOpen} />;
};
