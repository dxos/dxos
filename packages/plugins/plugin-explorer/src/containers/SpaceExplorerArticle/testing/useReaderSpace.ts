//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useEffect, useRef, useState } from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import { type Client, useClient } from '@dxos/react-client';
import { type Space, useSpaces } from '@dxos/react-client/echo';

import { type AccessModel, loadAccess } from './access.ts';
import { type SeedResult, seedCompany } from './seed.ts';
import { type View } from './view.ts';

/** The choice of no reader, to whom nothing is withheld. */
export const EVERYTHING = 'everything';

/** The access model, once its grants are made. */
export const useAccessModel = (): AccessModel | undefined => {
  const [model, setModel] = useState<AccessModel>();
  useEffect(() => {
    let isCurrent = true;
    void loadAccess().then((loaded) => isCurrent && setModel(loaded));
    return () => {
      isCurrent = false;
    };
  }, []);
  return model;
};

export type ReaderSpace = { space: Space; seeded: SeedResult };

/** A space that holds what one reader has of the company. */
const createSpace = (client: Client, name: string, view: View): Effect.Effect<ReaderSpace> =>
  Effect.gen(function* () {
    const space = yield* Effect.promise(() => client.spaces.create({ name }));
    yield* Effect.promise(() => space.waitUntilReady());
    const seeded = seedCompany(space.db, view);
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
  const [made, setMade] = useState<{ key: string; space: ReaderSpace }>();
  useEffect(() => {
    if (!isReady || !view) {
      return;
    }
    let isCurrent = true;
    const pending = spaces.current.get(key) ?? EffectEx.runPromise(createSpace(client, key, view));
    spaces.current.set(key, pending);
    void pending.then((space) => {
      if (isCurrent) {
        setMade({ key, space });
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [client, key, view, isReady]);
  return made?.key === key ? made.space : undefined;
};
