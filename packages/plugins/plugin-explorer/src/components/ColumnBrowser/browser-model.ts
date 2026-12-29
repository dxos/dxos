//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Type } from '@dxos/echo';
import { URI } from '@dxos/keys';
import { type Hue } from '@dxos/ui-types';

import { describeType, labelOf, readableName } from '../ObjectCard/index.ts';
import {
  RELATION_ENDS,
  type RelationEnd,
  SOURCE_PATH,
  TARGET_PATH,
  findType,
  getRelationEnds,
  getTypeRefs,
} from '../SchemaDiagram/index.ts';
import { shortTypename } from '../Visualization/index.ts';
import { type BrowserAnchor } from './browser-source.ts';

/** Where a column's objects come from; all but `type` start from the objects selected in the column before it. */
export const ColumnSource = Schema.Union([
  Schema.Struct({ kind: Schema.Literal('type'), typename: Schema.String }),
  /** What the selected objects refer to at that path. */
  Schema.Struct({ kind: Schema.Literal('ref'), path: Schema.String }),
  /** The objects of the type that refer to a selected one at that path. */
  Schema.Struct({ kind: Schema.Literal('incoming'), typename: Schema.String, path: Schema.String }),
  /** The relations of the type that have a selected object at that end. */
  Schema.Struct({ kind: Schema.Literal('relation'), typename: Schema.String, end: Schema.Literals(RELATION_ENDS) }),
]);
export type ColumnSource = Schema.Schema.Type<typeof ColumnSource>;

/** What the browser must know of a selected object to say where it leads, so that the model reads no data. */
export type BrowserItem = BrowserAnchor & {
  typename: string;
  /** The paths of its refs that are set. */
  refs: readonly string[];
};

// Annotated, so that a schema made of this one names `BrowserItem` and not the URI inside it.
export const BrowserItem: Schema.Codec<BrowserItem> = Schema.Struct({
  id: Schema.String,
  uri: URI.Schema,
  typename: Schema.String,
  refs: Schema.Array(Schema.String),
});

export const BrowserColumn = Schema.Struct({
  /** Absent until there is a type to show. */
  source: Schema.optional(ColumnSource),
  filter: Schema.String,
  /** In the order they were selected. */
  selection: Schema.Array(BrowserItem),
  /** The row that carries the selection in place of its card. */
  selectedRef: Schema.optional(Schema.Struct({ id: Schema.String, path: Schema.String })),
});
export type BrowserColumn = Schema.Schema.Type<typeof BrowserColumn>;

/** Plain data, so that a viewer's place in the browser can be kept. */
export const BrowserState = Schema.Struct({ columns: Schema.Array(BrowserColumn) });
export type BrowserState = Schema.Schema.Type<typeof BrowserState>;

export type ColumnOptionGroup = 'types' | 'refs' | 'incoming' | 'relations';

/** An entry of a column's picker. */
export type ColumnOption = {
  id: string;
  group: ColumnOptionGroup;
  source: ColumnSource;
  /** The type, the property, or the relation with its direction. */
  label: string;
  /** Which end of a relation the ref is, rather than a property. */
  end?: RelationEnd;
  /** The type of the objects it leads to, unless they may be of any. */
  type?: string;
  icon?: string;
  hue?: Hue;
};

/** Names a source within its column. */
export const getSourceId = (source: ColumnSource): string => {
  switch (source.kind) {
    case 'type':
      return `type:${source.typename}`;
    case 'ref':
      return `ref:${source.path}`;
    case 'incoming':
      return `incoming:${source.typename}#${source.path}`;
    case 'relation':
      return `relation:${source.typename}#${source.end}`;
  }
};

export const createBrowser = (typename?: string): BrowserState => ({
  columns: [createColumn(typename === undefined ? undefined : { kind: 'type', typename })],
});

const createColumn = (source?: ColumnSource): BrowserColumn => ({
  ...(source && { source }),
  filter: '',
  selection: [],
});

/** The types of the objects a column starts from; undefined for the first, which starts from none. */
export const getColumnTypenames = ({ columns }: BrowserState, index: number): string[] | undefined =>
  index === 0 ? undefined : [...new Set(columns[index - 1]?.selection.map(({ typename }) => typename))];

/**
 * What a column can show: every object type in the first, and in a later one whatever leads on from objects of the types
 * given, which are the refs they have, the refs to them, and the relations they are an end of.
 */
export const getColumnOptions = (types: readonly Type.AnyEntity[], typenames?: readonly string[]): ColumnOption[] => {
  const latest = [...new Set(types.map((type) => Type.getTypename(type)))]
    .toSorted((left, right) => shortTypename(left).localeCompare(shortTypename(right)))
    .flatMap((typename) => findType(types, typename) ?? []);
  if (!typenames) {
    return latest
      .filter((type) => !Type.isRelation(type))
      .map((type) => {
        const { typename, name, icon, hue } = describeType(types, Type.getTypename(type));
        return createOption('types', { kind: 'type', typename }, { label: name, icon, hue });
      });
  }

  const contexts = latest.filter((type) => typenames.includes(Type.getTypename(type)));
  const describe = (typename: string | undefined) => {
    const style = typename === undefined ? undefined : describeType(types, typename);
    return { type: style?.name, icon: style?.icon, hue: style?.hue };
  };

  const refs = contexts.flatMap((type) =>
    getTypeRefs(type, types).map(({ path, properties, targets, end }) =>
      createOption(
        'refs',
        { kind: 'ref', path },
        {
          label: end ? readableName(end) : properties.map(labelOf).join(' › '),
          end,
          ...describe(targets.length === 1 ? targets[0] : undefined),
        },
      ),
    ),
  );
  const incoming = latest.flatMap((type) =>
    getTypeRefs(type, types)
      .filter(({ targets, end }) => !end && targets.some((target) => typenames.includes(target)))
      .map(({ path, properties }) =>
        createOption(
          'incoming',
          { kind: 'incoming', typename: Type.getTypename(type), path },
          { label: properties.map(labelOf).join(' › '), ...describe(Type.getTypename(type)) },
        ),
      ),
  );
  const relations = latest.flatMap((type) => {
    if (!Type.isRelation(type)) {
      return [];
    }
    const typename = Type.getTypename(type);
    const { source, target } = getRelationEnds(type);
    const { icon, hue } = describe(typename);
    const createRelation = (end: RelationEnd, other: string | undefined): ColumnOption => {
      const arrow = end === 'source' ? '→' : '←';
      const label = [shortTypename(typename), ...(other ? [arrow, shortTypename(other)] : [])].join(' ');
      return createOption('relations', { kind: 'relation', typename, end }, { label, icon, hue });
    };
    return [
      ...(source && typenames.includes(source) ? [createRelation('source', target)] : []),
      ...(target && typenames.includes(target) ? [createRelation('target', source)] : []),
    ];
  });

  const options = [...refs, ...incoming, ...relations];
  return options.filter(({ id }, index) => options.findIndex((other) => other.id === id) === index);
};

const createOption = (
  group: ColumnOptionGroup,
  source: ColumnSource,
  { label, type, icon, hue, end }: Pick<ColumnOption, 'label' | 'type' | 'icon' | 'hue' | 'end'>,
): ColumnOption => ({
  id: getSourceId(source),
  group,
  source,
  label,
  ...(type && { type }),
  ...(icon && { icon }),
  ...(hue && { hue }),
  ...(end && { end }),
});

/** The option a column shows, if it still offers it. */
export const describeSource = (
  types: readonly Type.AnyEntity[],
  typenames: readonly string[] | undefined,
  source: ColumnSource,
): ColumnOption | undefined => getColumnOptions(types, typenames).find(({ id }) => id === getSourceId(source));

export type SelectCardOptions = {
  types: readonly Type.AnyEntity[];
  /** Adds the object to the selection, or takes it out. */
  additive?: boolean;
};

/**
 * Selects an object, which the next column then starts from. That column keeps what it shows when the new selection
 * still offers it, so that moving down a list compares like with like. The only selected object, selected again, is
 * cleared; when a ref row carries its selection, the card takes that back instead.
 */
export const selectCard = (
  state: BrowserState,
  index: number,
  item: BrowserItem,
  { types, additive = false }: SelectCardOptions,
): BrowserState => {
  const column = state.columns[index];
  if (!column) {
    return state;
  }
  const others = column.selection.filter(({ id }) => id !== item.id);
  const isOnly = others.length === 0 && column.selection.length === 1;
  if (!additive && isOnly && !column.selectedRef) {
    return clearSelection(state, index);
  }
  const selection = !additive ? [item] : others.length < column.selection.length ? others : [...others, item];
  const { selectedRef: _, ...rest } = column;
  const columns = [...state.columns.slice(0, index), { ...rest, selection }];
  const options = getColumnOptions(types, getColumnTypenames({ columns }, index + 1));
  const current = state.columns[index + 1]?.source;
  const kept = current && options.find(({ id }) => id === getSourceId(current));
  const next = kept ?? getDefaultOption(options, selection, column.source);
  return next ? openNext(state, index, columns, next.source) : { columns };
};

/** Leaves a column as it was before anything in it was selected. */
const clearSelection = ({ columns }: BrowserState, index: number): BrowserState => {
  const { selectedRef: _, ...column } = columns[index];
  return { columns: [...columns.slice(0, index), { ...column, selection: [] }] };
};

/** Adds the column after `index`, or keeps the one there with those that follow when it would show the same. */
const openNext = (
  { columns: before }: BrowserState,
  index: number,
  columns: BrowserColumn[],
  source: ColumnSource,
): BrowserState => {
  const current = before[index + 1];
  const isSame =
    current?.source &&
    getSourceId(current.source) === getSourceId(source) &&
    getSelectionKey(before[index]) === getSelectionKey(columns[index]);
  return { columns: [...columns, ...(isSame ? before.slice(index + 1) : [createColumn(source)])] };
};

/** Tells one selection from another. */
export const getSelectionKey = (column: BrowserColumn | undefined): string =>
  column?.selection.map(({ id }) => id).join(',') ?? '';

/** The other end of a relation; else the first ref that is set, then what refers to the objects, then a relation. */
const getDefaultOption = (
  options: ColumnOption[],
  selection: BrowserItem[],
  source: ColumnSource | undefined,
): ColumnOption | undefined => {
  const otherEnd = source?.kind === 'relation' && (source.end === 'source' ? TARGET_PATH : SOURCE_PATH);
  const isSet = ({ source }: ColumnOption) =>
    source.kind === 'ref' && selection.some(({ refs }) => refs.includes(source.path));
  return (
    options.find(({ source }) => source.kind === 'ref' && source.path === otherEnd) ??
    options.find(isSet) ??
    options.find(({ group }) => group !== 'refs') ??
    options[0]
  );
};

/** Selects a ref of one object, which the next column then shows; selected again, it is cleared. */
export const selectRef = (state: BrowserState, index: number, item: BrowserItem, path: string): BrowserState => {
  const column = state.columns[index];
  if (!column) {
    return state;
  }
  if (column.selectedRef?.id === item.id && column.selectedRef.path === path) {
    return clearSelection(state, index);
  }
  const columns = [
    ...state.columns.slice(0, index),
    { ...column, selection: [item], selectedRef: { id: item.id, path } },
  ];
  return openNext(state, index, columns, { kind: 'ref', path });
};

/** Shows something else in a column. A ref row that led to it no longer does, so its card takes the selection back. */
export const pickSource = ({ columns }: BrowserState, index: number, source: ColumnSource): BrowserState => ({
  columns: [
    ...columns
      .slice(0, index)
      .map(({ selectedRef, ...column }, at) => (selectedRef && at < index - 1 ? { ...column, selectedRef } : column)),
    createColumn(source),
  ],
});

/**
 * The state without what a type that is no longer known left in it: the columns from the first that lists such a type
 * are closed, and the one before it has nothing selected. Undefined when the first column lists one.
 */
export const reconcileBrowser = (state: BrowserState, types: readonly Type.AnyEntity[]): BrowserState | undefined => {
  // Nothing was listed when the state was made, so it has nothing to keep but what was typed.
  if (state.columns[0]?.source === undefined) {
    return undefined;
  }
  const known = new Set(types.map((type) => Type.getTypename(type)));
  const stale = state.columns.findIndex(
    ({ source }) => source !== undefined && source.kind !== 'ref' && !known.has(source.typename),
  );
  return stale < 0 ? state : stale === 0 ? undefined : clearSelection(state, stale - 1);
};

/** Narrows a column. A selected object that no longer matches stays selected, so the columns after it stay. */
export const setFilter = ({ columns }: BrowserState, index: number, filter: string): BrowserState => ({
  columns: columns.map((column, at) => (at === index ? { ...column, filter } : column)),
});
