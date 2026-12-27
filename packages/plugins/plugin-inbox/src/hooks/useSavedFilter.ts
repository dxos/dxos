//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import { useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { type Database, Filter, Obj, Tag } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { type EntityId } from '@dxos/keys';
import { type UseQueryFilterProps, useQueryFilter } from '@dxos/react-ui-query';
import { TagIndex } from '@dxos/schema';

import { type Calendar, type Mailbox } from '#types';

import { POPOVER_SAVE_FILTER } from '../constants.ts';
import { getFilterTagUris } from '../util/index.ts';

export type QueryFilterOwner = Mailbox.Mailbox | Calendar.Calendar;

export type UseSavedFilterProps = Pick<UseQueryFilterProps, 'tags' | 'initialText'> & {
  /** Object the filter is saved onto (its `filters` list backs the saved-view nodes in the navtree). */
  owner: QueryFilterOwner;
};

/** The filter box of the mailbox and calendar toolbars, whose Save opens the save-filter popover. */
export const useSavedFilter = ({ owner, ...props }: UseSavedFilterProps) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const handleSave = useCallback(
    (filter: string, anchor: HTMLButtonElement | null) => {
      void invokePromise(LayoutOperation.UpdatePopover, {
        subject: POPOVER_SAVE_FILTER,
        state: true,
        variant: 'virtual',
        anchor,
        props: { owner, filter },
      });
    },
    [owner, invokePromise],
  );

  return useQueryFilter({ ...props, db: Obj.getDatabase(owner), onSave: handleSave });
};

const EMPTY_TAG_IDS_ATOM = Atom.make((): readonly (readonly [string, readonly EntityId[]])[] => []);

/**
 * Resolves a filter's root tag terms to member ids from `tagIndex`, read reactively so a search scoped
 * to a tag's members re-runs when that tag's membership changes — feed objects carry no `meta.tags`.
 */
export const useFilterTagIds = (tagIndex: TagIndex.TagIndex | undefined, filter: Filter.Any | undefined) => {
  const tagUris = useMemo(() => getFilterTagUris(filter), [filter]);
  const tagUrisKey = tagUris.join(',');
  const atom = useMemo(
    () =>
      tagIndex && tagUris.length > 0
        ? Atom.make((get) => tagUris.map((tagUri) => [tagUri, get(TagIndex.taggedIdsAtom(tagIndex, tagUri))] as const))
        : EMPTY_TAG_IDS_ATOM,
    // tagUris is a fresh array each render; key on its membership (tagUrisKey) instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tagIndex, tagUrisKey],
  );
  const tagIds = useAtomValue(atom);
  return useCallback((tagUri: string) => tagIds.find(([uri]) => uri === tagUri)?.[1], [tagIds]);
};

/** Tag registry keyed by the Tag object's URI — the id space of `meta.tags`, a `TagIndex`, and the QueryBuilder's tag terms. */
export const useTagMap = (db: Database.Database | undefined): Tag.Map => {
  const tags = useQuery(db, Filter.type(Tag.Tag));
  return useMemo(
    () =>
      tags.reduce<Tag.Map>((acc, tag) => {
        acc[Obj.getURI(tag).toString()] = tag;
        return acc;
      }, {}),
    [tags],
  );
};
