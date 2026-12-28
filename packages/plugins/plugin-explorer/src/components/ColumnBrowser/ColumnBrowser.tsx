//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';

import { Type } from '@dxos/echo';
import * as Hooks from '@dxos/react-ui/Hooks';
import { Flex } from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import type * as Util from '@dxos/react-ui/Util';

import { ExplorerNamespace } from '../../namespace.ts';
import {
  type BrowserState,
  createBrowser,
  getColumnTypenames,
  getSelectionKey,
  getSourceId,
  pickSource,
  reconcileBrowser,
  selectCard,
  selectRef,
  setFilter,
} from './browser-model.ts';
import { type BrowserSource } from './browser-source.ts';
import {
  BrowserColumn,
  type BrowserColumnProps,
  COLUMN_WIDTH,
  DEFAULT_LIMIT,
  DEFAULT_SEARCH_DEBOUNCE_MS,
} from './BrowserColumn.tsx';

export type ColumnBrowserProps = Util.ThemedClassName<{
  source: BrowserSource;
  /** The type the first column opens on; the one with the most objects when absent. */
  typename?: string;
  /** How many cards a column lists, at most. */
  limit?: number;
  /** How long typing must pause before a search is made. */
  searchDebounceMs?: number;
  /** What was chosen, when it is kept outside; the browser keeps it itself without `onStateChange`. */
  state?: BrowserState;
  onStateChange?: (state: BrowserState | undefined) => void;
}> &
  Pick<BrowserColumnProps, 'canOpen' | 'onOpen'>;

/**
 * Columns of cards, each of which shows what the objects selected in the one before it lead to: what they refer to,
 * what refers to them, or their relations.
 */
export const ColumnBrowser = ({
  classNames,
  source,
  typename,
  limit = DEFAULT_LIMIT,
  searchDebounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
  state: controlled,
  onStateChange,
  canOpen,
  onOpen,
}: ColumnBrowserProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const { types } = source;
  const counts = useAtomValue(source.counts);
  const initial = useMemo(() => {
    // The type that was asked for may be one of a plugin that has since been turned off.
    const isKnown = types.some((type) => Type.getTypename(type) === typename);
    return createBrowser(isKnown ? typename : getLargestType(types, counts));
  }, [typename, types, counts]);

  // Until something is chosen the first column follows the counts, which arrive after the first render.
  const [own, setOwn] = useState<BrowserState>();
  const chosen = onStateChange ? controlled : own;
  const setChosen = onStateChange ?? setOwn;
  // A type that is asked for afterwards starts the browser again from it; what was kept is for the type it opens on.
  const openedOnRef = useRef(typename);
  useEffect(() => {
    if (openedOnRef.current !== typename) {
      openedOnRef.current = typename;
      setChosen(undefined);
    }
  }, [typename]);
  // A plugin that is turned off takes its types with it, while the browser stays mounted.
  const state = useMemo(() => reconcile(chosen, types, initial), [chosen, types, initial]);
  const update = (change: (state: BrowserState) => BrowserState) => setChosen(change(state));

  return (
    <ScrollArea.Root orientation='horizontal' classNames={['w-full', classNames]}>
      <ScrollArea.Viewport
        role='group'
        aria-label={t('column-browser.label')}
        classNames='flex'
        data-testid='column-browser'
        data-browser
      >
        {state.columns.map((column, index) => (
          <BrowserColumn
            // Another list has its own scroll position and search text.
            key={[index, column.source && getSourceId(column.source), getSelectionKey(state.columns[index - 1])].join()}
            index={index}
            source={source}
            column={column}
            limit={limit}
            searchDebounceMs={searchDebounceMs}
            context={state.columns[index - 1]?.selection}
            contextTypenames={getColumnTypenames(state, index)}
            onSourceChange={(next) => update((state) => pickSource(state, index, next))}
            onFilterChange={(filter) => update((state) => setFilter(state, index, filter))}
            onSelect={(item, options) => update((state) => selectCard(state, index, item, { types, ...options }))}
            onListKeyDown={handleListKeys}
            canOpen={canOpen}
            onOpen={onOpen}
            onRefSelect={(item, path) => update((state) => selectRef(state, index, item, path))}
          />
        ))}
        {state.columns.length === 1 && state.columns[0].selection.length === 0 && (
          <Flex center classNames={[COLUMN_WIDTH, 'h-full text-description']} role='status'>
            {t('column-browser.unselected.message')}
          </Flex>
        )}
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

ColumnBrowser.displayName = 'ColumnBrowser';

/** What was chosen, or the first column anew with the text typed into it, when its type is gone or was never there. */
const reconcile = (
  chosen: BrowserState | undefined,
  types: readonly Type.AnyEntity[],
  initial: BrowserState,
): BrowserState => {
  const kept = chosen && reconcileBrowser(chosen, types);
  const filter = chosen?.columns[0]?.filter;
  return kept ?? (filter ? setFilter(initial, 0, filter) : initial);
};

const getLargestType = (
  types: readonly Type.AnyEntity[],
  counts: Readonly<Record<string, number>>,
): string | undefined => {
  const countOf = (typename: string) => counts[typename] ?? 0;
  return types
    .filter((type) => !Type.isRelation(type))
    .map((type) => Type.getTypename(type))
    .reduce<string | undefined>(
      (largest, typename) => (largest === undefined || countOf(typename) > countOf(largest) ? typename : largest),
      undefined,
    );
};

/** The left and right arrows move between the columns, to the card selected there or else to the first. */
const handleListKeys = (event: KeyboardEvent<HTMLElement>) => {
  const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (offset === 0 || event.defaultPrevented) {
    return;
  }
  const { currentTarget } = event;
  const lists = [...(currentTarget.closest('[data-browser]')?.querySelectorAll('[data-browser-list]') ?? [])];
  const next = lists[lists.indexOf(currentTarget) + offset];
  const card =
    next?.querySelector<HTMLElement>('[data-testid="object-card"][data-selected]') ??
    next?.querySelector<HTMLElement>('[data-testid="object-card"]');
  if (card) {
    event.preventDefault();
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
};
