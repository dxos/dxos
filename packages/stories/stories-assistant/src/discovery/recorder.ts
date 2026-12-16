//
// Copyright 2026 DXOS.org
//

import { useEffect, useReducer } from 'react';

import { initialState, reduce, replay } from './reducer.ts';
import { type DiscoveryEvent, type DiscoveryState } from './types.ts';

/** An event as it is emitted, before the recorder stamps when it happened. */
export type Emitted = WithoutTime<DiscoveryEvent>;

type WithoutTime<Event> = Event extends unknown ? Omit<Event, 'at'> : never;

/**
 * What a session did, as events, kept so a view that subscribes late still sees all of it. The instrumented sandbox
 * and broker emit into it; the panels read the state folded from it.
 */
export class Recorder {
  readonly #events: DiscoveryEvent[] = [];
  readonly #listeners = new Set<(event: DiscoveryEvent) => void>();
  #ids = 0;

  get events(): readonly DiscoveryEvent[] {
    return this.#events;
  }

  /** A fresh id for a script or a call, unique in this recorder. */
  nextId(prefix: string): string {
    return `${prefix}${++this.#ids}`;
  }

  emit(event: Emitted): void {
    const stamped: DiscoveryEvent = { ...event, at: Date.now() };
    this.#events.push(stamped);
    this.#listeners.forEach((listener) => listener(stamped));
  }

  /** Calls `listener` with each later event; returns the unsubscribe. */
  subscribe(listener: (event: DiscoveryEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

type Action = { type: 'reset'; events: readonly DiscoveryEvent[] } | { type: 'event'; event: DiscoveryEvent };

const fold = (state: DiscoveryState, action: Action): DiscoveryState =>
  action.type === 'reset' ? replay(action.events) : reduce(state, action.event);

/** The view of what `recorder` has recorded, kept current as events arrive. */
export const useDiscoveryState = (recorder: Recorder): DiscoveryState => {
  const [state, dispatch] = useReducer(fold, initialState);
  useEffect(() => {
    dispatch({ type: 'reset', events: recorder.events });
    return recorder.subscribe((event) => dispatch({ type: 'event', event }));
  }, [recorder]);
  return state;
};
