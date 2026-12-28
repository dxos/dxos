//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as TypeOptions from '@dxos/app-toolkit/TypeOptions';
import { Collection, type Database, Type } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';

import { getRelationEnds } from '#components';

/**
 * The user-facing types of a space: those the active plugins define and those stored in the space itself, with the
 * relations that join two of them.
 */
export const useSpaceTypes = (db: Database.Database | undefined): Type.AnyEntity[] => {
  const types = useQuery(db, TypeOptions.allTypesQuery);
  const contributed = Hooks.useCapabilities(AppCapabilities.Schema);
  return useMemo(() => {
    // The registry keeps the types of a plugin that is disabled.
    const active = new Set(contributed.flat().map((type) => Type.getURI(type).toString()));
    const available = types.filter(
      (type) => Type.getDatabase(type) !== undefined || active.has(Type.getURI(type).toString()),
    );
    const objects = available.filter(
      (type) => TypeOptions.isUserType(type) && Type.getTypename(type) !== Type.getTypename(Collection.Collection),
    );
    const typenames = new Set(objects.map((type) => Type.getTypename(type)));
    const relations = available.filter((type) => {
      if (!Type.isRelation(type)) {
        return false;
      }
      const { source, target } = getRelationEnds(type);
      return source !== undefined && target !== undefined && typenames.has(source) && typenames.has(target);
    });
    return [...objects, ...relations].toSorted((left, right) =>
      Type.getTypename(left).localeCompare(Type.getTypename(right)),
    );
  }, [types, contributed]);
};
