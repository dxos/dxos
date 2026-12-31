//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as TypeOptions from '@dxos/app-toolkit/TypeOptions';
import { Collection, type Database, Type } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { countTypes, getRelationEnds } from '@dxos/react-ui-explorer';

/**
 * Which types of a space to list: those that have objects, those marked as user-facing, which are the ones the create
 * dialog offers, or all of them.
 */
export type TypeScope = 'populated' | 'user' | 'all';

export const TYPE_SCOPES: readonly TypeScope[] = ['populated', 'user', 'all'];

export type UseSpaceTypesOptions = {
  scope?: TypeScope;
};

const NO_COUNTS: Atom.Atom<Readonly<Record<string, number>>> = Atom.make({});

/**
 * The user-facing types of a space: those the active plugins define and those stored in the space itself, with the
 * relations that join two of them.
 */
export const useSpaceTypes = (
  db: Database.Database | undefined,
  { scope = 'user' }: UseSpaceTypesOptions = {},
): Type.AnyEntity[] => {
  const types = useQuery(db, TypeOptions.allTypesQuery);
  const contributed = Hooks.useCapabilities(AppCapabilities.Schema);
  // Counted only when asked for, so the other scopes do not follow every object that is added.
  const counts = useAtomValue(useMemo(() => (db && scope === 'populated' ? countTypes(db) : NO_COUNTS), [db, scope]));
  return useMemo(() => {
    // The registry keeps the types of a plugin that is disabled.
    const active = new Set(contributed.flat().map((type) => Type.getURI(type).toString()));
    const available = types.filter(
      (type) => Type.getDatabase(type) !== undefined || active.has(Type.getURI(type).toString()),
    );
    const objects = available.filter(
      (type) =>
        TypeOptions.isUserType(type, { includeHidden: scope === 'all' }) &&
        Type.getTypename(type) !== Type.getTypename(Collection.Collection) &&
        (scope !== 'populated' || (counts[Type.getTypename(type)] ?? counts[Type.getURI(type).toString()] ?? 0) > 0),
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
  }, [types, contributed, scope, counts]);
};
