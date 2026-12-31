//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useEffect, useRef, useState } from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import { type Client, useClient } from '@dxos/react-client';
import { type Space, useSpaces } from '@dxos/react-client/echo';

import { type SeedResult, seedWorkspace } from './seed.ts';
import { type View } from './view.ts';

/** The choice of no reader, to whom nothing is withheld. */
export const EVERYTHING = 'everything';

/** What a load gives, once it has; `load` is held to its identity, so it is made once. */
export const useLoaded = <T>(load: () => Promise<T>): T | undefined => {
  const [loaded, setLoaded] = useState<{ load: () => Promise<T>; value: T }>();
  useEffect(() => {
    let isCurrent = true;
    void load().then((value) => isCurrent && setLoaded({ load, value }));
    return () => {
      isCurrent = false;
    };
  }, [load]);
  return loaded?.load === load ? loaded.value : undefined;
};

export type ReaderSpace = { space: Space; seeded: SeedResult };

/** A space that holds what one reader has of a workspace. */
const createSpace = (client: Client, name: string, view: View): Effect.Effect<ReaderSpace> =>
  Effect.gen(function* () {
    const space = yield* Effect.promise(() => client.spaces.create({ name }));
    yield* Effect.promise(() => space.waitUntilReady());
    const seeded = seedWorkspace(space.db, view);
    yield* Effect.promise(() => space.db.flush({ indexes: true }));
    return { space, seeded };
  });

/**
 * The reader's space. The explorer reads a whole database, so each reader gets a space of their own with what they may
 * read, made when first chosen.
 */
export const useReaderSpace = (key: string, view: View | undefined): ReaderSpace | undefined => {
  const client = useClient();
  // The identity is there once its first space is, and a space cannot be made before it.
  const isReady = useSpaces().length > 0;
  const spaces = useRef(new Map<string, Promise<ReaderSpace>>());
  const mounted = useRef<AbortController>(undefined);
  const [made, setMade] = useState<{ key: string; space: ReaderSpace }>();
  useEffect(() => {
    const controller = new AbortController();
    mounted.current = controller;
    return () => {
      controller.abort();
      spaces.current.clear();
    };
  }, []);
  useEffect(() => {
    const signal = mounted.current?.signal;
    if (!isReady || !view) {
      return;
    }
    let isCurrent = true;
    const pending = spaces.current.get(key) ?? EffectEx.runPromise(createSpace(client, key, view), { signal });
    spaces.current.set(key, pending);
    pending.then(
      (space) => {
        if (isCurrent) {
          setMade({ key, space });
        }
      },
      (error) => {
        // A space abandoned because the explorer closed is no failure; any other is.
        if (!signal?.aborted) {
          throw error;
        }
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [client, key, view, isReady]);
  return made?.key === key ? made.space : undefined;
};
