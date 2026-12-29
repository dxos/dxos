//
// Copyright 2026 DXOS.org
//

import { type QueryAST, isEncodedReference } from '@dxos/echo-protocol';
import { DXN, EID, type SpaceId } from '@dxos/keys';

import type * as Mount from './Mount.ts';
import type * as RowId from './RowId.ts';

/** Where a filter is resolved: the mount asked, and the row an id names. */
export type RoutingContext = {
  mount: Mount.Mount;
  resolveId: (id: string) => RowId.Decoded | undefined;
};

/** The mappings a filter can match rows of; undefined when it names neither a type nor an id. */
export const filterMappings = (
  filter: QueryAST.Filter,
  context: RoutingContext,
): readonly Mount.TypeMapping[] | undefined => {
  const { mount, resolveId } = context;
  switch (filter.type) {
    case 'object': {
      const { typename, id } = filter;
      if (typename !== null) {
        return mount.types.filter((mapping) => matchesType(mapping, typename)).slice(0, 1);
      }
      if (id && id.length > 0) {
        const rows = id.map(resolveId);
        return mount.types.filter((mapping) => rows.some((row) => row !== undefined && isRowOf(row, mount, mapping)));
      }
      return undefined;
    }
    case 'and': {
      const named = filter.filters
        .map((inner) => filterMappings(inner, context))
        .filter((mappings) => mappings !== undefined);
      // Ids that name no row here must not hide the type named beside them.
      const [smallest] = named
        .filter((mappings) => mappings.length > 0)
        .sort((left, right) => left.length - right.length);
      return smallest ?? named[0];
    }
    case 'or': {
      const alternatives = filter.filters.map((inner) => filterMappings(inner, context));
      const named = alternatives.filter((mappings) => mappings !== undefined);
      return named.length === alternatives.length ? [...new Set(named.flat())] : undefined;
    }
    default:
      return undefined;
  }
};

/** An unversioned type name matches every version. */
export const matchesType = (mapping: Pick<Mount.TypeMapping, 'typename' | 'version'>, typename: string): boolean => {
  const dxn = DXN.tryMake(typename);
  if (!dxn || DXN.getName(dxn) !== mapping.typename) {
    return false;
  }
  const version = DXN.getVersion(dxn);
  return version === undefined || version === mapping.version;
};

export const isRowOf = (row: RowId.Decoded, mount: Mount.Mount, mapping: Mount.TypeMapping): boolean =>
  row.mount.name === mount.name && row.mapping.typename === mapping.typename;

/** Every object id a query names in a filter by id and, unless `spaceId` makes refs addresses, as the target of a ref. */
export const namedIds = (query: QueryAST.Query, spaceId?: SpaceId): string[] =>
  filtersOf(query).flatMap((filter) => filterIds(filter, spaceId));

const filtersOf = (query: QueryAST.Query): QueryAST.Filter[] => {
  switch (query.type) {
    case 'select':
      return [query.filter];
    case 'filter':
      return [...filtersOf(query.selection), query.filter];
    case 'order':
    case 'limit':
    case 'skip':
    case 'options':
    case 'aggregate':
    case 'from':
      return filtersOf(query.query);
    case 'reference-traversal':
    case 'incoming-references':
    case 'relation':
    case 'relation-traversal':
    case 'hierarchy-traversal':
      return filtersOf(query.anchor);
    case 'union':
      return query.queries.flatMap(filtersOf);
    case 'set-difference':
      return [...filtersOf(query.source), ...filtersOf(query.exclude)];
  }
};

const filterIds = (filter: QueryAST.Filter, spaceId: SpaceId | undefined): string[] => {
  switch (filter.type) {
    case 'object':
      return [...(filter.id ?? []), ...Object.values(filter.props).flatMap((inner) => filterIds(inner, spaceId))];
    case 'compare':
    case 'contains':
      return spaceId ? [] : refIds([filter.value]);
    case 'in':
      return spaceId ? [] : refIds(toListedRefs(filter.values));
    case 'and':
    case 'or':
      return filter.filters.flatMap((inner) => filterIds(inner, spaceId));
    case 'not':
      return filterIds(filter.filter, spaceId);
    default:
      return [];
  }
};

/** The values of an `in` filter on a ref, with text as the ref of that URI, since ECHO compares a listed ref by its URI. */
export const toListedRefs = (values: readonly unknown[]): unknown[] =>
  values.map((value) => (typeof value === 'string' ? { '/': value } : value));

const refIds = (values: readonly unknown[]): string[] =>
  values.flatMap((value) => {
    const eid = isEncodedReference(value) ? EID.tryParse(value['/']) : undefined;
    return (eid && EID.getEntityId(eid)) ?? [];
  });
