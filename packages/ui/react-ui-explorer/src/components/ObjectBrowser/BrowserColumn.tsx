//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { useVirtualizer } from '@tanstack/react-virtual';
import * as Atom from 'effect/reactivity/Atom';
import React, { type KeyboardEvent, createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { Entity, type Type } from '@dxos/echo';
import * as Button from '@dxos/react-ui/Button';
import * as Focus from '@dxos/react-ui/Focus';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as ScrollContainer from '@dxos/react-ui/ScrollContainer';
import * as Select from '@dxos/react-ui/Select';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Util from '@dxos/react-ui/Util';

import { translationKey } from '#translations';

import { DEFAULT_ICON, ObjectCard } from '../ObjectCard/index.ts';
import { getTypeRefs, readRefTargets } from '../SchemaBrowser/index.ts';
import {
  type BrowserColumn as BrowserColumnState,
  type BrowserItem,
  type ColumnOption,
  type ColumnOptionGroup,
  type ColumnSource,
  getColumnOptions,
  getSourceId,
} from './browser-model.ts';
import {
  type BrowserAnchor,
  type BrowserPage,
  type BrowserPageAtom,
  type BrowserPageOptions,
  type BrowserSource,
  type BrowserStars,
} from './browser-source.ts';

/** Fixed, so that the columns line up however long their cards' texts are. */
export const COLUMN_WIDTH = 'w-80 shrink-0';

/** How many cards a column lists at most, unless told otherwise. */
export const DEFAULT_LIMIT = 200;

export const DEFAULT_SEARCH_DEBOUNCE_MS = 200;

/** About the height of a card with three fields and two refs; each is measured once it is shown. */
const ESTIMATED_CARD_HEIGHT = 200;

const CARD_GAP = 8;

const GROUPS: ColumnOptionGroup[] = ['types', 'refs', 'incoming', 'relations'];

const EMPTY_PAGE: BrowserPageAtom = Atom.make({ entities: [], truncated: false });

export type BrowserColumnProps = {
  index: number;
  source: BrowserSource;
  column: BrowserColumnState;
  /** How many cards the column lists, at most. */
  limit: number;
  /** How long typing must pause before a search is made. */
  searchDebounceMs: number;
  /** The objects the column starts from; none for the first. */
  context?: readonly BrowserAnchor[];
  /** The types of those objects. */
  contextTypenames?: string[];
  onSourceChange: (source: ColumnSource) => void;
  onFilterChange: (filter: string) => void;
  onSelect: (item: BrowserItem, options: { additive: boolean }) => void;
  onRefSelect: (item: BrowserItem, path: string) => void;
  /** Keys pressed in the list that move out of it. */
  onListKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  /** Is as wide as the pane it scrolls in, and stops at its start. */
  fill?: boolean;
  /** Steps to the column before or after, where `fill` shows one at a time; unset at the end with none. */
  onPrevious?: () => void;
  onNext?: () => void;
} & Pick<ColumnContextValue, 'canOpen' | 'onOpen'>;

/** A list of cards under a picker of what to list and a search of it. */
export const BrowserColumn = ({
  index,
  source,
  column,
  limit,
  searchDebounceMs,
  context,
  contextTypenames,
  onSourceChange,
  onFilterChange,
  onSelect,
  onRefSelect,
  onListKeyDown,
  fill,
  onPrevious,
  onNext,
  canOpen,
  onOpen,
}: BrowserColumnProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { types } = source;
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (index > 0) {
      rootRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }, [index]);

  const contextKey = context?.map(({ uri }) => uri).join(' ');
  const sourceId = column.source && getSourceId(column.source);
  // Keyed by what the ids and the source say, since both are new objects whenever the browser changes.
  const pageAtom = useMemo(
    () =>
      column.source ? readPage(source, column.source, context ?? [], { filter: column.filter, limit }) : EMPTY_PAGE,
    [source, sourceId, contextKey, column.filter, limit],
  );
  const page = useAtomValue(pageAtom);
  const titlesAtom = useMemo(() => source.titles(page?.entities ?? []), [source, page]);
  const titles = useAtomValue(titlesAtom);

  const toItem = (entity: Entity.Unknown): BrowserItem => {
    const type = Entity.getType(entity);
    return {
      id: entity.id,
      uri: Entity.getURI(entity),
      typename: Entity.getTypename(entity) ?? '',
      refs: type
        ? getTypeRefs(type, types).flatMap((ref) => (readRefTargets(ref, entity).length > 0 ? [ref.path] : []))
        : [],
    };
  };

  const tileContext: ColumnContextValue = {
    types,
    titles,
    column,
    stars: source.stars,
    canOpen,
    onOpen,
    onSelect: (entity, options) => onSelect(toItem(entity), options),
    onRefSelect: (entity, path) => onRefSelect(toItem(entity), path),
  };

  const notes = page
    ? [
        ...(page.searchedFirst
          ? [t('object-browser.searched.message', { count: limit })]
          : page.truncated
            ? [t('object-browser.truncated.message', { count: page.entities.length })]
            : []),
        ...(page.missing ? [t('object-browser.missing.message', { count: page.missing })] : []),
        ...(page.failed && page.entities.length > 0
          ? [
              page.reason
                ? t('object-browser.partial-reason.message', { reason: page.reason })
                : t('object-browser.partial.message'),
            ]
          : []),
      ]
    : [];
  const count = page && `${page.entities.length}${page.truncated ? '+' : ''}`;
  const [edges, setEdges] = useState<ScrollEdges>(NO_EDGES);
  const listed = page !== undefined && page.entities.length > 0;

  return (
    <Panel.Root
      classNames={[fill ? 'w-full shrink-0 snap-start' : COLUMN_WIDTH, 'border-e border-separator']}
      data-testid='object-browser.column'
      data-source={sourceId}
      data-count={count}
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
          {fill && (
            <>
              <Button.Root
                variant='ghost'
                iconOnly
                icon='ph--caret-left--regular'
                label={t('object-browser.previous.label')}
                disabled={!onPrevious}
                data-testid='object-browser.previous'
                onClick={onPrevious}
              />
              <Button.Root
                variant='ghost'
                iconOnly
                icon='ph--caret-right--regular'
                label={t('object-browser.next.label')}
                disabled={!onNext}
                data-testid='object-browser.next'
                onClick={onNext}
              />
            </>
          )}
        </Toolbar.Root>
        <Toolbar.Root>
          <SearchInput
            value={column.filter}
            // A column with no type lists nothing, and takes another key when it gets one, which drops what was typed.
            disabled={!column.source}
            debounceMs={searchDebounceMs}
            onValueChange={onFilterChange}
          />
        </Toolbar.Root>
      </Panel.Header>
      <ColumnContext.Provider value={tileContext}>
        <Panel.Body classNames='relative'>
          {!page || page.entities.length === 0 ? (
            <Status.Empty
              classNames='h-full'
              role={page?.failed ? 'alert' : 'status'}
              data-testid='object-browser.message'
            >
              {page?.failed && page.reason
                ? t('object-browser.failed-reason.message', { reason: page.reason })
                : t(getMessage(page))}
            </Status.Empty>
          ) : (
            <CardList
              classNames='h-full'
              entities={page.entities}
              onListKeyDown={onListKeyDown}
              onEdgesChange={setEdges}
            />
          )}
          <ScrollContainer.Fade edge='top' visible={listed && edges.top} classNames={FADE_HEIGHT} />
          <ScrollContainer.Fade edge='bottom' visible={listed && edges.bottom} classNames={FADE_HEIGHT} />
        </Panel.Body>
      </ColumnContext.Provider>
      <Panel.Footer>
        <Toolbar.Root>
          {page && !page.truncated && (
            <Toolbar.Text classNames='text-fg-subtle' data-testid='object-browser.count'>
              {t('object-browser.count.label', { count: page.entities.length })}
            </Toolbar.Text>
          )}
          {notes.length > 0 && (
            <Toolbar.Text classNames='text-fg-subtle' data-testid='object-browser.note'>
              {notes.join(' · ')}
            </Toolbar.Text>
          )}
        </Toolbar.Root>
      </Panel.Footer>
    </Panel.Root>
  );
};

BrowserColumn.displayName = 'BrowserColumn';

/** What a column without cards says. */
const getMessage = (page: BrowserPage | undefined) =>
  !page
    ? 'object-browser.loading.message'
    : page.failed
      ? 'object-browser.failed.message'
      : 'object-browser.empty.message';

const readPage = (
  browser: BrowserSource,
  source: ColumnSource,
  anchors: readonly BrowserAnchor[],
  options: BrowserPageOptions,
): BrowserPageAtom => {
  switch (source.kind) {
    case 'type':
      return browser.query(source.typename, options);
    case 'ref':
      return browser.targets(anchors, source.path, options);
    case 'incoming':
      return browser.incoming(anchors, source.typename, source.path, options);
    case 'relation':
      return browser.relations(anchors, source.typename, source.end, options);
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
  const { t } = Hooks.useTranslation(translationKey);
  const contextKey = contextTypenames?.join();
  const options = useMemo(() => getColumnOptions(types, contextTypenames), [types, contextKey]);
  const labelOf = ({ group, label, type, end }: ColumnOption) =>
    group === 'incoming'
      ? t('object-browser.incoming.label', { type, property: label })
      : end
        ? t(`object-card.${end}.label`)
        : label;
  const groups = GROUPS.map((group) => ({
    group,
    items: options
      .filter((option) => option.group === group)
      .map((option) => ({
        value: option.id,
        label: labelOf(option),
        icon: option.icon ?? DEFAULT_ICON,
        iconHue: option.hue,
      })),
  })).filter(({ items }) => items.length > 0);

  return (
    <Select.Root
      classNames='grow'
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
        classNames='w-full'
        aria-label={t('object-browser.type.label')}
        placeholder={t('object-browser.type.placeholder')}
        data-testid='object-browser.type'
      />
      <Select.Content>
        {groups.map(({ group, items }) => (
          <Select.ItemGroup key={group}>
            <Select.ItemGroupLabel>{t(`object-browser.group.${group}.label`)}</Select.ItemGroupLabel>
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
  disabled?: boolean;
  debounceMs: number;
  onValueChange: (value: string) => void;
};

/** Reports the text once typing pauses, since each text is another query. */
const SearchInput = ({ value, disabled, debounceMs, onValueChange }: SearchInputProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const [text, setText] = useState(value);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  return (
    <Input.Root
      noAutoFill
      disabled={disabled}
      aria-label={t('object-browser.search.placeholder')}
      placeholder={t('object-browser.search.placeholder')}
      value={text}
      onChange={({ target }) => {
        setText(target.value);
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => onValueChange(target.value), debounceMs);
      }}
      end={
        text ? (
          <Button.Root
            variant='ghost'
            iconOnly
            icon='ph--x--regular'
            label={t('search.reset.label')}
            data-testid='object-browser.search.reset'
            onClick={() => {
              setText('');
              clearTimeout(timerRef.current);
              onValueChange('');
            }}
          />
        ) : (
          <Icon.Icon icon='ph--magnifying-glass--regular' />
        )
      }
      data-testid='object-browser.search'
    />
  );
};

//
// List
//

/** The edges of a list that it has cards beyond, which are the ones a fade covers. */
type ScrollEdges = { top: boolean; bottom: boolean };

const NO_EDGES: ScrollEdges = { top: false, bottom: false };

/** Short enough that the card at an edge stays readable. */
const FADE_HEIGHT = 'h-8';

type CardListProps = {
  entities: Entity.Unknown[];
  onListKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onEdgesChange?: (edges: ScrollEdges) => void;
};

/** Mounts only the cards near those in view. */
const CardList = Util.composable<HTMLDivElement, CardListProps>(
  ({ entities, onListKeyDown, onEdgesChange, children: _, ...props }, forwardedRef) => {
    const [viewport, setViewport] = useState<HTMLElement | null>(null);
    const virtualizer = useVirtualizer({
      count: entities.length,
      getScrollElement: () => viewport,
      // Of a source whose rows have a key of several columns, only the id tells one object from another.
      getItemKey: (index) => entities[index].id,
      estimateSize: () => ESTIMATED_CARD_HEIGHT,
      gap: CARD_GAP,
      paddingStart: CARD_GAP,
      paddingEnd: CARD_GAP,
      overscan: 8,
    });

    const size = virtualizer.getTotalSize();
    useEffect(() => {
      if (!viewport || !onEdgesChange) {
        return;
      }
      const report = () =>
        onEdgesChange({
          top: viewport.scrollTop > 0,
          bottom: viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1,
        });
      report();
      viewport.addEventListener('scroll', report, { passive: true });
      // The room for the list changes with the window, which moves no scroll position.
      const observer = new ResizeObserver(report);
      observer.observe(viewport);
      return () => {
        viewport.removeEventListener('scroll', report);
        observer.disconnect();
      };
    }, [viewport, size, onEdgesChange]);

    return (
      <Focus.Group
        {...Util.composableProps(props)}
        asChild
        onKeyDown={onListKeyDown}
        data-browser-list
        ref={forwardedRef}
      >
        <ScrollArea.Root orientation='vertical'>
          {/* The scroll padding is the gap between cards, so a card the arrow keys move to is shown whole, clear of the edge. */}
          <ScrollArea.Viewport classNames='px-2 scroll-py-2' ref={setViewport}>
            <div role='none' className='relative w-full' style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map(({ key, index, start }) => (
                <div
                  key={key}
                  role='none'
                  className='absolute inset-x-0 top-0'
                  style={{ transform: `translateY(${start}px)` }}
                  data-index={index}
                  ref={virtualizer.measureElement}
                >
                  <EntityTile entity={entities[index]} />
                </div>
              ))}
            </div>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Focus.Group>
    );
  },
);

CardList.displayName = 'CardList';

//
// Tile
//

type ColumnContextValue = {
  types: readonly Type.AnyEntity[];
  /** The titles of what the cards refer to, by the URI of the ref. */
  titles: Readonly<Record<string, string>>;
  column: BrowserColumnState;
  stars?: BrowserStars;
  /** Whether an object can be opened as a place of its own; every one, when absent. */
  canOpen?: (entity: Entity.Unknown) => boolean;
  onOpen?: (entity: Entity.Unknown) => void;
  onSelect: (entity: Entity.Unknown, options: { additive: boolean }) => void;
  onRefSelect: (entity: Entity.Unknown, path: string) => void;
};

const NOT_STARRED = Atom.make(false);

const ColumnContext = createContext<ColumnContextValue | undefined>(undefined);

type EntityTileProps = { entity: Entity.Unknown };

const EntityTile = ({ entity }: EntityTileProps) => {
  const context = useContext(ColumnContext);
  const snapshot = useAtomValue(Entity.atom(entity));
  const starred = useAtomValue(context?.stars?.starred(entity.id) ?? NOT_STARRED);
  const type = Entity.getType(entity);
  const refLabels = useMemo(() => {
    const refs = type && context ? getTypeRefs(type, context.types) : [];
    return Object.fromEntries(
      refs.flatMap((ref) => {
        const [target] = ref.many ? [] : readRefTargets(ref, snapshot);
        return target ? [[ref.path, context?.titles[target.ref.uri]]] : [];
      }),
    );
  }, [type, snapshot, context?.types, context?.titles]);
  if (!context) {
    return null;
  }

  const { types, column, stars, canOpen, onOpen, onSelect, onRefSelect } = context;
  const selected = column.selection.some(({ id }) => id === entity.id);
  const selectedRef = column.selectedRef?.id === entity.id ? column.selectedRef.path : undefined;
  return (
    // A selected ref row carries the selection in place of its card.
    <Focus.Item asChild selected={selected && selectedRef === undefined}>
      <ObjectCard
        object={entity}
        types={types}
        refLabels={refLabels}
        selected={selected}
        selectedRef={selectedRef}
        // Every card of a column of one type would say the same.
        hideType={column.source !== undefined && column.source.kind !== 'ref'}
        starred={starred}
        onStarredChange={stars && ((value) => stars.set(entity, value))}
        onOpen={onOpen && (canOpen?.(entity) ?? true) ? () => onOpen(entity) : undefined}
        onSelect={(options) => onSelect(entity, options)}
        onRefSelect={(path) => onRefSelect(entity, path)}
        classNames='select-none'
      />
    </Focus.Item>
  );
};

EntityTile.displayName = 'EntityTile';
