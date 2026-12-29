//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useEffect, useMemo, useSyncExternalStore } from 'react';

import { type Obj, type Query } from '@dxos/echo';
import { type Projection } from '@dxos/echo-orm';
import * as Button from '@dxos/react-ui/Button';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { type PagerState, makePager } from './pager.ts';
import { formatCount } from './styles.ts';

/** Runs one page of an ECHO query against the mounted databases; the signal tells that its answer is not wanted. */
export type RunQuery = (
  query: Query.Query<Obj.Unknown>,
  request: Projection.PageRequest,
  signal?: AbortSignal,
) => Promise<Projection.QueryPage>;

export type PagedQuery<T extends Obj.Unknown> = PagerState<T> & {
  hasMore: boolean;
  loadMore: () => void;
};

const noop = () => {};

/** The state of a list whose query names nothing to read. */
const IDLE: PagerState<never> = { objects: [], first: [], unfit: 0, loading: false };
const getIdle = () => IDLE;
const subscribeIdle = () => noop;

/**
 * Runs `query` a page at a time: the first page whenever the query changes, the next on `loadMore`.
 * Each query has a pager of its own, so neither the rows nor the cursor of one before can show up in it.
 */
export const usePagedQuery = <T extends Obj.Unknown>(
  runQuery: RunQuery,
  query: Query.Query<T> | undefined,
  isResult: (object: Obj.Unknown) => object is T,
): PagedQuery<T> => {
  const pager = useMemo(
    () => query && makePager((request, signal) => runQuery(query, request, signal), isResult),
    [runQuery, query, isResult],
  );
  const state = useSyncExternalStore<PagerState<T>>(pager?.subscribe ?? subscribeIdle, pager?.getState ?? getIdle);
  useEffect(() => {
    pager?.start();
    return pager?.close;
  }, [pager]);
  return { ...state, hasMore: state.next !== undefined, loadMore: pager?.loadMore ?? noop };
};

/** The text of a list with no rows, which says `none` only once its query has answered. */
export const describeEmpty = ({ loading, error }: Pick<PagerState<Obj.Unknown>, 'loading' | 'error'>, none: string) =>
  loading ? 'Loading…' : error ? 'Not loaded.' : none;

type QueryStatusProps = {
  paged: PagedQuery<Obj.Unknown>;
  engine: string;
  /** Shows a button for the next page; a list that pages as it scrolls needs none. */
  pager?: boolean;
  /** Where the query itself asks for fewer rows than match; shown first, as the row cuts a long text short. */
  cuts?: readonly string[];
};

/** One status row: every footer holds one, so the columns end on rows of one height. */
export const StatusRow = ({ children, ...props }: PropsWithChildren<{ 'role'?: string; 'data-testid'?: string }>) => (
  <Toolbar.Root>
    <Toolbar.Text {...props} classNames='text-xs text-fg-muted'>
      {children}
    </Toolbar.Text>
  </Toolbar.Root>
);

/** Shows what the query cost: rows loaded, query and mapping time, and what each source reported. */
export const QueryStatus = ({
  paged: { objects, page, unfit, error, loading, hasMore, loadMore },
  engine,
  pager,
  cuts = [],
}: QueryStatusProps) => (
  <Toolbar.Root>
    <Toolbar.Text classNames='text-xs text-fg-muted' role={error ? 'alert' : 'status'}>
      {error ? (
        // The row cuts a long message short.
        <span title={error}>{error}</span>
      ) : page ? (
        <>
          {cuts.length > 0 && <span data-testid='orm.cuts'>truncated ({cuts.join('; ')}) · </span>}
          <span data-testid='orm.status'>
            {formatCount(objects.length)}
            {hasMore && '+'} rows{unfit > 0 && ` (${formatCount(unfit)} left out)`} · {engine}{' '}
            {page.sources.reduce((total, { sqlMs }) => total + sqlMs, 0).toFixed(1)} ms · map {page.mapMs.toFixed(1)} ms
            · {formatCount(page.resident)} in memory
          </span>
          {' · '}
          <span data-testid='orm.sources'>
            {page.sources
              .map(
                ({ mount, state, sqlMs, truncated }) =>
                  `${mount}: ${state}, ${sqlMs.toFixed(1)} ms${truncated ? ', truncated' : ''}`,
              )
              .join('; ')}
          </span>
          {loading && ' · loading…'}
        </>
      ) : (
        loading && 'Loading…'
      )}
    </Toolbar.Text>
    {pager && (
      <Button.Root
        variant='ghost'
        iconOnly
        icon='ph--caret-right--regular'
        label='Next page'
        disabled={!hasMore}
        onClick={loadMore}
        data-testid='orm.next'
      />
    )}
  </Toolbar.Root>
);

type LoadingRowProps = {
  /** The cursor of the next page; a new one asks again, even when the page before added no rows. */
  cursor?: string;
  onReached: () => void;
};

/**
 * The last row of a list that has more pages. A windowed list mounts it only when the view nears the
 * end, so mounting it is the signal to fetch the next page.
 */
export const LoadingRow = ({ cursor, onReached }: LoadingRowProps) => {
  useEffect(() => {
    onReached();
  }, [cursor, onReached]);
  return (
    <Layout.Flex gap='sm' align='center' classNames='p-2 text-sm text-fg-muted' role='status' data-testid='orm.loading'>
      <Icon.Icon icon='ph--spinner--regular' classNames='animate-spin' />
      Loading…
    </Layout.Flex>
  );
};
