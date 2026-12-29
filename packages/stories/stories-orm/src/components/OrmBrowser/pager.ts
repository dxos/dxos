//
// Copyright 2026 DXOS.org
//

import { type Obj } from '@dxos/echo';
import { type Projection } from '@dxos/echo-orm';

const PAGE_SIZE = 50;

export type PagerState<T extends Obj.Unknown> = {
  objects: T[];
  /** The objects of the first page, one array for as long as more pages arrive. */
  first: T[];
  /** The page fetched last. */
  page?: Projection.QueryPage;
  /** Rows of all pages that were left out, as they do not fit their type. */
  unfit: number;
  error?: string;
  /** The cursor of the next page; absent at the end, or once a source stopped answering. */
  next?: string;
  /** A page has been asked for and has not answered. */
  loading: boolean;
};

export type Pager<T extends Obj.Unknown> = {
  getState: () => PagerState<T>;
  subscribe: (listener: () => void) => () => void;
  /** Asks for the first page, again after `close`. */
  start: () => void;
  /** Asks for the next page, unless there is none or one is on its way. */
  loadMore: () => void;
  /** Cancels the request on its way, whose answer is then dropped. */
  close: () => void;
};

/** Names the sources that did not answer, whose rows are missing from the list, and why where they said so. */
const describeFailures = ({ sources, errors }: Projection.QueryPage): string | undefined => {
  const failed = sources.filter(({ state }) => state !== 'ok');
  return failed.length > 0
    ? `Source did not answer: ${failed
        .map(({ mount, state }) => `${mount} (${state})${errors[mount] ? `: ${errors[mount]}` : ''}`)
        .join(', ')}`
    : undefined;
};

/** Reads one query a page at a time. */
export const makePager = <T extends Obj.Unknown>(
  runPage: (request: Projection.PageRequest, signal: AbortSignal) => Promise<Projection.QueryPage>,
  isResult: (object: Obj.Unknown) => object is T,
): Pager<T> => {
  // Loading before the first request, so that a list never says it is empty before it has asked.
  let state: PagerState<T> = { objects: [], first: [], unfit: 0, loading: true };
  let controller = new AbortController();
  const listeners = new Set<() => void>();
  const setState = (next: PagerState<T>) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const fetchPage = (cursor?: string) => {
    const { signal } = controller;
    setState({ ...state, loading: true });
    runPage({ cursor, limit: PAGE_SIZE }, signal).then(
      (page) => {
        if (!signal.aborted) {
          const objects = page.objects.filter(isResult);
          setState({
            objects: [...state.objects, ...objects],
            first: cursor === undefined ? objects : state.first,
            page,
            unfit: state.unfit + page.unfit,
            error: describeFailures(page),
            // The same cursor again means a source failed, and asking at once would repeat that without end.
            next: page.next === cursor ? undefined : page.next,
            loading: false,
          });
        }
      },
      (cause) => {
        if (!signal.aborted) {
          setState({ ...state, error: String(cause), next: undefined, loading: false });
        }
      },
    );
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => {
      controller.abort();
      controller = new AbortController();
      state = { objects: [], first: [], unfit: 0, loading: true };
      fetchPage();
    },
    loadMore: () => {
      if (!state.loading && state.next !== undefined) {
        fetchPage(state.next);
      }
    },
    close: () => controller.abort(),
  };
};
