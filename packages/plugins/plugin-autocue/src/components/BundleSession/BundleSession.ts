//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import { type Manifest, type PlayerController, type PlayerState, loadBundle } from '@dxos/autocue/player';

export type BundleState =
  | { status: 'loading' }
  | { status: 'ready'; manifest: Manifest }
  | { status: 'error'; error: string };

/**
 * One Flow object's bundle as its plank and its companions share it: the article plays it and reports the demo and
 * chapter on screen; the companions (chapters, spec, …) follow that and seek through the article's controller.
 */
export type BundleSnapshot = {
  url?: string;
  bundle: BundleState;
  player?: PlayerState;
  controller?: PlayerController;
};

type Entry = {
  snapshot: BundleSnapshot;
  listeners: Set<() => void>;
  fiber?: Fiber.Fiber<void>;
};

const INITIAL: BundleSnapshot = { bundle: { status: 'loading' } };

/** Sessions by Flow object id; a plank and its companions mount and unmount together, so entries are small and few. */
const entries = new Map<string, Entry>();

const getEntry = (id: string): Entry => {
  let entry = entries.get(id);
  if (!entry) {
    entry = { snapshot: INITIAL, listeners: new Set() };
    entries.set(id, entry);
  }
  return entry;
};

const update = (id: string, next: Partial<BundleSnapshot>) => {
  const entry = getEntry(id);
  entry.snapshot = { ...entry.snapshot, ...next };
  entry.listeners.forEach((listener) => listener());
};

/** Loads `url` into the session unless it already holds it; a load for a url since replaced is dropped. */
const load = (id: string, url: string) => {
  const entry = getEntry(id);
  if (entry.snapshot.url === url) {
    return;
  }
  if (entry.fiber) {
    void Effect.runFork(Fiber.interrupt(entry.fiber));
  }
  update(id, { url, bundle: { status: 'loading' }, player: undefined });
  const settle = (bundle: BundleState) => {
    if (getEntry(id).snapshot.url === url) {
      update(id, { bundle });
    }
  };
  entry.fiber = Effect.runFork(
    loadBundle(url).pipe(
      Effect.match({
        onFailure: (error) => settle({ status: 'error', error: error.message }),
        onSuccess: (manifest) => settle({ status: 'ready', manifest }),
      }),
    ),
  );
};

/** The shared session for a Flow object; loads its bundle from `url` (the article and every companion pass it). */
export const useBundleSession = (id: string, url: string | undefined) => {
  const subscribe = useCallback(
    (listener: () => void) => {
      const entry = getEntry(id);
      entry.listeners.add(listener);
      return () => entry.listeners.delete(listener);
    },
    [id],
  );
  const snapshot = useSyncExternalStore(subscribe, () => getEntry(id).snapshot);

  useEffect(() => {
    if (url) {
      load(id, url);
    }
  }, [id, url]);

  const actions = useMemo(
    () => ({
      setPlayer: (player: PlayerState) => update(id, { player }),
      setController: (controller: PlayerController | null) => update(id, { controller: controller ?? undefined }),
    }),
    [id],
  );

  return { ...snapshot, ...actions };
};
