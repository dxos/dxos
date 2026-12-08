//
// Copyright 2026 DXOS.org
//

import { useEffect, useMemo, useReducer, useState } from 'react';

import { initialState, reduce } from './reducer.ts';
import { type EventSource, ReplaySource, type ReplayStatus } from './source.ts';
import { type DemoEvent, type DiscoveryState } from './types.ts';

/** The view of the session `source` emits, kept current as events arrive. */
export const useEventSource = (source: EventSource): DiscoveryState => {
  const [state, dispatch] = useReducer(reduce, initialState);
  useEffect(() => source.subscribe(dispatch), [source]);
  return state;
};

export type UseReplayOptions = {
  autoplay?: boolean;
  /** Start with this many events already emitted; `events.length` opens on the end state. */
  cursor?: number;
  speed?: number;
};

export type UseReplayResult = {
  source: ReplaySource;
  status: ReplayStatus;
  state: DiscoveryState;
};

/** Replays a recorded session, with the source's controls and its playback status. */
export const useReplay = (
  events: readonly DemoEvent[],
  { autoplay = true, cursor, speed }: UseReplayOptions = {},
): UseReplayResult => {
  const source = useMemo(() => new ReplaySource(events, { cursor, speed }), [events, cursor, speed]);
  const [status, setStatus] = useState(source.status);
  useEffect(() => {
    const unsubscribe = source.onStatus(setStatus);
    setStatus(source.status);
    if (autoplay) {
      source.play();
    }
    return () => {
      unsubscribe();
      source.pause();
    };
  }, [source, autoplay]);

  const state = useEventSource(source);
  return { source, status, state };
};

/** A ref whose element is scrolled into view whenever `dependency` changes, so a growing log follows its tail. */
export const useFollowTail = <T extends HTMLElement>(dependency: unknown) => {
  const [element, setElement] = useState<T | null>(null);
  useEffect(() => {
    element?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [element, dependency]);
  return setElement;
};
