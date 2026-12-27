//
// Copyright 2026 DXOS.org
//

import { type QueryAST, isEncodedReference } from '@dxos/echo-protocol';
import { DXN, EID } from '@dxos/keys';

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
export const matchesType = (mapping: Mount.TypeMapping, typename: string): boolean => {
  const dxn = DXN.tryMake(typename);
  if (!dxn || DXN.getName(dxn) !== mapping.typename) {
    return false;
  }
  const version = DXN.getVersion(dxn);
  return version === undefined || version === mapping.version;
};

export const isRowOf = (row: RowId.Decoded, mount: Mount.Mount, mapping: Mount.TypeMapping): boolean =>
  row.mount.name === mount.name && row.mapping.typename === mapping.typename;

/** Every object id a query names, in a filter by id or as the target of a ref. */
export const namedIds = (query: QueryAST.Query): string[] => {
  switch (query.type) {
    case 'select':
      return filterIds(query.filter);
    case 'filter':
      return [...namedIds(query.selection), ...filterIds(query.filter)];
    case 'order':
    case 'limit':
    case 'skip':
    case 'options':
    case 'aggregate':
    case 'from':
      return namedIds(query.query);
    case 'reference-traversal':
    case 'incoming-references':
    case 'relation':
    case 'relation-traversal':
    case 'hierarchy-traversal':
      return namedIds(query.anchor);
    case 'union':
      return query.queries.flatMap(namedIds);
    case 'set-difference':
      return [...namedIds(query.source), ...namedIds(query.exclude)];
  }
};

const filterIds = (filter: QueryAST.Filter): string[] => {
  switch (filter.type) {
    case 'object':
      return [...(filter.id ?? []), ...Object.values(filter.props).flatMap(filterIds)];
    case 'compare':
    case 'contains':
      return refIds([filter.value]);
    case 'in':
      return refIds(filter.values);
    case 'and':
    case 'or':
      return filter.filters.flatMap(filterIds);
    case 'not':
      return filterIds(filter.filter);
    default:
      return [];
  }
};

const refIds = (values: readonly unknown[]): string[] =>
  values.flatMap((value) => {
    const eid = isEncodedReference(value) ? EID.tryParse(value['/']) : undefined;
    return (eid && EID.getEntityId(eid)) ?? [];
  });
