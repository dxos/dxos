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
import { Filter, Query } from '@dxos/echo';
import { type Space } from '@dxos/react-client/echo';

const atomEmpty = Atom.make(() => [] as const);

/**
 * Atom of raw trace messages for a space — the input to `buildExecutionGraph`.
 */
export const getTraceMessagesAtom = (space: Space): Atom.Atom<readonly Trace.Message[]> =>
  pipe(
    space.db.query(FeedTraceSink.query).atom,
    Atom.map(
      (feeds) =>
        // Query across ALL trace feeds: writers race on feed creation (the edge's indexer-backed
        // lookup can miss a not-yet-indexed feed and create a duplicate), so a space may hold
        // several trace feeds — reading only one would silently drop the others' events.
        space.db.query(
          feeds.length > 0
            ? // Every invocation appends to the feed; the host refreshes this heavy read in the background.
              Query.type(Trace.Message)
                .options({ refresh: 'background' })
                .from([...feeds])
            : (Query.select(Filter.nothing()) as Query.Query<never>),
        ).atom,
    ),
    (atom) => Atom.make((get) => get(get(atom))),
  );

export type UseTraceMessagesOptions = {
  /** Caps the re-render rate; the feed emits per message, which is far faster than a reader can read. */
  debounce?: Duration.Duration;
};

/**
 * Subscribes to the space invocation trace feed.
 */
export const useTraceMessages = (
  space?: Space,
  { debounce }: UseTraceMessagesOptions = {},
): readonly Trace.Message[] => {
  const atom = useMemo(() => {
    if (!space) {
      return atomEmpty;
    }
    const traces = getTraceMessagesAtom(space);
    return debounce ? traces.pipe(Atom.debounce(debounce)) : traces;
  }, [space, debounce]);
  return useAtomValue(atom);
};
