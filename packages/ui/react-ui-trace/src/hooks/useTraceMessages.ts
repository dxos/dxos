//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Duration from 'effect/Duration';
import { pipe } from 'effect/Function';
import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import { FeedTraceSink } from '@dxos/compute-runtime';
import * as Trace from '@dxos/compute/Trace';
import { type Feed, Filter, Order, Query } from '@dxos/echo';
import { type Space } from '@dxos/react-client/echo';

const atomEmpty = Atom.make(() => [] as const);

export type TraceMessagesOptions = {
  /**
   * Reads only the newest `limit` messages. A trace feed only grows and a live reader re-reads its
   * query on every append, so an unbounded reader costs more with every message the space ever traced.
   */
  limit?: number;
};

/**
 * Query for the messages of the given trace feeds; with a `limit`, the newest ones, which the feed
 * scan caps itself rather than reading the whole feed.
 */
export const traceMessagesQuery = (
  feeds: readonly Feed.Feed[],
  { limit }: TraceMessagesOptions = {},
): Query.Query<Trace.Message> => {
  // Every invocation appends to the feed; the host re-runs this heavy read at low priority.
  const query = Query.type(Trace.Message)
    .options({ priority: 'low' })
    .from([...feeds]);
  return limit === undefined ? query : query.orderBy(Order.natural('desc')).limit(limit);
};

/**
 * Atom of raw trace messages for a space — the input to `buildExecutionGraph`.
 */
export const getTraceMessagesAtom = (
  space: Space,
  options: TraceMessagesOptions = {},
): Atom.Atom<readonly Trace.Message[]> =>
  pipe(
    space.db.query(FeedTraceSink.query).atom,
    Atom.map(
      (feeds) =>
        // Query across ALL trace feeds: writers race on feed creation (the edge's indexer-backed
        // lookup can miss a not-yet-indexed feed and create a duplicate), so a space may hold
        // several trace feeds — reading only one would silently drop the others' events.
        space.db.query(
          feeds.length > 0
            ? traceMessagesQuery(feeds, options)
            : (Query.select(Filter.nothing()) as Query.Query<never>),
        ).atom,
    ),
    (atom) => Atom.make((get) => get(get(atom))),
  );

export type UseTraceMessagesOptions = TraceMessagesOptions & {
  /** Caps the re-render rate; the feed emits per message, which is far faster than a reader can read. */
  debounce?: Duration.Duration;
};

/**
 * Subscribes to the space invocation trace feed.
 */
export const useTraceMessages = (
  space?: Space,
  { debounce, limit }: UseTraceMessagesOptions = {},
): readonly Trace.Message[] => {
  const atom = useMemo(() => {
    if (!space) {
      return atomEmpty;
    }
    const traces = getTraceMessagesAtom(space, { limit });
    return debounce ? traces.pipe(Atom.debounce(debounce)) : traces;
  }, [space, debounce, limit]);
  return useAtomValue(atom);
};
