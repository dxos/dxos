//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, {
  type KeyboardEvent,
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Entity, type Type } from '@dxos/echo';
import { Mosaic, type MosaicTileProps } from '@dxos/react-ui-mosaic';
import * as Focus from '@dxos/react-ui/Focus';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import { Flex } from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Select from '@dxos/react-ui/Select';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { ExplorerNamespace } from '../../namespace.ts';
import { ObjectCard } from '../ObjectCard/index.ts';
import { getTypeRefs, readRefTargets } from '../SchemaDiagram/index.ts';
import {
  type BrowserColumn as BrowserColumnState,
  type BrowserItem,
  type ColumnOption,
  type ColumnOptionGroup,
  type ColumnSource,
  getColumnOptions,
  getSourceId,
} from './browser-model.ts';
import { type BrowserPageAtom, type BrowserPageOptions, type BrowserSource } from './browser-source.ts';
import { entityIdOf } from './database-source.ts';

/** Fixed, so that the columns line up however long their cards' texts are. */
export const COLUMN_WIDTH = 'w-80 shrink-0';

/** How many cards a column lists, at most. */
export const COLUMN_LIMIT = 200;

const SEARCH_DEBOUNCE_MS = 200;

/** About the height of a card with three fields and two refs; each is measured once it is shown. */
const ESTIMATED_CARD_HEIGHT = 200;

const CARD_GAP = 8;

const GROUPS: ColumnOptionGroup[] = ['types', 'refs', 'incoming', 'relations'];

const EMPTY_PAGE: BrowserPageAtom = Atom.make({ entities: [], truncated: false });

export type BrowserColumnProps = {
  index: number;
  source: BrowserSource;
  column: BrowserColumnState;
  /** The ids of the objects the column starts from; none for the first. */
  contextIds?: string[];
  /** The types of those objects. */
  contextTypenames?: string[];
  onSourceChange: (source: ColumnSource) => void;
  onFilterChange: (filter: string) => void;
  onSelect: (item: BrowserItem, options: { additive: boolean }) => void;
  onRefSelect: (item: BrowserItem, path: string) => void;
  /** Keys pressed in the list that move out of it. */
  onListKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
};

/** A list of cards under a picker of what to list and a search of it. */
export const BrowserColumn = ({
  index,
  source,
  column,
  contextIds,
  contextTypenames,
  onSourceChange,
  onFilterChange,
  onSelect,
  onRefSelect,
  onListKeyDown,
}: BrowserColumnProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const { types } = source;
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (index > 0) {
      rootRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }, [index]);

  const contextKey = contextIds?.join();
  const sourceId = column.source && getSourceId(column.source);
  // Keyed by what the ids and the source say, since both are new objects whenever the browser changes.
  const pageAtom = useMemo(
    () =>
      column.source
        ? readPage(source, column.source, contextIds ?? [], { filter: column.filter, limit: COLUMN_LIMIT })
        : EMPTY_PAGE,
    [source, sourceId, contextKey, column.filter],
  );
  const page = useAtomValue(pageAtom);
  const titlesAtom = useMemo(() => source.titles(page?.entities ?? []), [source, page]);
  const titles = useAtomValue(titlesAtom);

  const toItem = (entity: Entity.Unknown): BrowserItem => {
    const type = Entity.getType(entity);
    return {
      id: entity.id,
      typename: Entity.getTypename(entity) ?? '',
      refs: type
        ? getTypeRefs(type, types).flatMap((ref) => (readRefTargets(ref, entity).length > 0 ? [ref.path] : []))
        : [],
    };
  };

  const context: ColumnContextValue = {
    types,
    titles,
    column,
    onSelect: (entity, options) => onSelect(toItem(entity), options),
    onRefSelect: (entity, path) => onRefSelect(toItem(entity), path),
  };

  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  const count = page && `${page.entities.length}${page.truncated ? '+' : ''}`;

  return (
    <Panel.Root
      classNames={[COLUMN_WIDTH, 'border-e border-separator']}
      data-testid='column-browser.column'
      data-source={sourceId}
      ref={rootRef}
    >
      <Panel.Header>
        <Toolbar.Root>
          <SourcePicker
            types={types}
            contextTypenames={contextTypenames}
            value={sourceId}
            onValueChange={onSourceChange}
          />
          <Toolbar.Text classNames='text-end text-description' data-testid='column-browser.count'>
            {count}
          </Toolbar.Text>
        </Toolbar.Root>
        <Toolbar.Root>
          <SearchInput value={column.filter} onValueChange={onFilterChange} />
        </Toolbar.Root>
      </Panel.Header>
      <ColumnContext.Provider value={context}>
        <Panel.Body asChild>
          {!page || page.entities.length === 0 ? (
            <Flex center classNames='text-description' role='status'>
              {t(page ? 'column-browser.empty.message' : 'column-browser.loading.message')}
            </Flex>
          ) : (
            <Focus.Group asChild onKeyDown={onListKeyDown} data-browser-list>
              <Mosaic.Container asChild withFocus>
                <ScrollArea.Root orientation='vertical'>
                  <ScrollArea.Viewport classNames='px-2' ref={setViewport}>
                    <Mosaic.VirtualStack
                      Tile={EntityTile}
                      items={page.entities}
                      getId={getEntityId}
                      gap={CARD_GAP}
                      draggable={false}
                      getScrollElement={() => viewport}
                      estimateSize={() => ESTIMATED_CARD_HEIGHT}
                    />
                  </ScrollArea.Viewport>
                </ScrollArea.Root>
              </Mosaic.Container>
            </Focus.Group>
          )}
        </Panel.Body>
      </ColumnContext.Provider>
      {page?.truncated && (
        <Panel.Footer>
          <Toolbar.Root>
            <Toolbar.Text classNames='text-description'>
              {t('column-browser.truncated.message', { count: COLUMN_LIMIT })}
            </Toolbar.Text>
          </Toolbar.Root>
        </Panel.Footer>
      )}
    </Panel.Root>
  );
};

BrowserColumn.displayName = 'BrowserColumn';

const getEntityId = (entity: Entity.Unknown) => entity.id;

const readPage = (
  browser: BrowserSource,
  source: ColumnSource,
  ids: string[],
  options: BrowserPageOptions,
): BrowserPageAtom => {
  switch (source.kind) {
    case 'type':
      return browser.query(source.typename, options);
    case 'ref':
      return browser.targets(ids, source.path, options);
    case 'incoming':
      return browser.incoming(ids, source.typename, source.path, options);
    case 'relation':
      return browser.relations(ids, source.typename, source.end, options);
  }
};

//
// Header
//

type SourcePickerProps = {
  types: readonly Type.AnyEntity[];
  contextTypenames?: string[];
  value?: string;
  onValueChange: (source: ColumnSource) => void;
};

const SourcePicker = ({ types, contextTypenames, value, onValueChange }: SourcePickerProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const contextKey = contextTypenames?.join();
  const options = useMemo(() => getColumnOptions(types, contextTypenames), [types, contextKey]);
  const labelOf = ({ group, label, type, end }: ColumnOption) =>
    group === 'incoming'
      ? t('column-browser.incoming.label', { type, property: label })
      : end
        ? t(`object-card.${end}.label`)
        : label;
  const groups = GROUPS.map((group) => ({
    group,
    items: options
      .filter((option) => option.group === group)
      .map((option) => ({ value: option.id, label: labelOf(option), icon: option.icon, iconHue: option.hue })),
  })).filter(({ items }) => items.length > 0);

  return (
    <Select.Root
      items={groups.flatMap(({ items }) => items)}
      value={value === undefined ? [] : [value]}
      onValueChange={({ value: [id] }) => {
        const option = options.find((option) => option.id === id);
        if (option) {
          onValueChange(option.source);
        }
      }}
    >
      <Select.Trigger
        aria-label={t('column-browser.type.label')}
        placeholder={t('column-browser.type.placeholder')}
        data-testid='column-browser.type'
      />
      <Select.Content>
        {groups.map(({ group, items }) => (
          <Select.ItemGroup key={group}>
            <Select.ItemGroupLabel>{t(`column-browser.group.${group}.label`)}</Select.ItemGroupLabel>
            {items.map((item) => (
              <Select.Item key={item.value} item={item} />
            ))}
          </Select.ItemGroup>
        ))}
      </Select.Content>
    </Select.Root>
  );
};

type SearchInputProps = {
  value: string;
  onValueChange: (value: string) => void;
};

/** Reports the text once typing pauses, since each text is another query. */
const SearchInput = ({ value, onValueChange }: SearchInputProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const [text, setText] = useState(value);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  return (
    <Input.Root
      noAutoFill
      aria-label={t('column-browser.search.placeholder')}
      placeholder={t('column-browser.search.placeholder')}
      value={text}
      onChange={({ target }) => {
        setText(target.value);
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => onValueChange(target.value), SEARCH_DEBOUNCE_MS);
      }}
      end={<Icon.Icon icon='ph--magnifying-glass--regular' />}
      data-testid='column-browser.search'
    />
  );
};

//
// Tile
//

type ColumnContextValue = {
  types: readonly Type.AnyEntity[];
  /** The titles of what the cards refer to, by id. */
  titles: Readonly<Record<string, string>>;
  column: BrowserColumnState;
  onSelect: (entity: Entity.Unknown, options: { additive: boolean }) => void;
  onRefSelect: (entity: Entity.Unknown, path: string) => void;
};

const ColumnContext = createContext<ColumnContextValue | undefined>(undefined);

type EntityTileProps = Pick<MosaicTileProps<Entity.Unknown>, 'data' | 'location'>;

const EntityTile = forwardRef<HTMLDivElement, EntityTileProps>(({ data: entity, location }, forwardedRef) => {
  const context = useContext(ColumnContext);
  const snapshot = useAtomValue(Entity.atom(entity));
  const type = Entity.getType(entity);
  const refLabels = useMemo(() => {
    const refs = type && context ? getTypeRefs(type, context.types) : [];
    return Object.fromEntries(
      refs.flatMap((ref) => {
        const [target] = ref.many ? [] : readRefTargets(ref, snapshot);
        const id = target && entityIdOf(target.ref);
        return id ? [[ref.path, context?.titles[id]]] : [];
      }),
    );
  }, [type, snapshot, context?.types, context?.titles]);
  if (!context) {
    return null;
  }

  const { types, column, onSelect, onRefSelect } = context;
  const selected = column.selection.some(({ id }) => id === entity.id);
  const selectedRef = column.selectedRef?.id === entity.id ? column.selectedRef.path : undefined;
  return (
    <Mosaic.Tile asChild id={entity.id} data={entity} location={location}>
      {/* A selected ref row carries the selection in place of its card. */}
      <Focus.Item asChild selected={selected && selectedRef === undefined}>
        <ObjectCard
          object={entity}
          types={types}
          refLabels={refLabels}
          selected={selected}
          selectedRef={selectedRef}
          onSelect={(options) => onSelect(entity, options)}
          onRefSelect={(path) => onRefSelect(entity, path)}
          classNames='select-none'
          ref={forwardedRef}
        />
      </Focus.Item>
    </Mosaic.Tile>
  );
});

EntityTile.displayName = 'EntityTile';
