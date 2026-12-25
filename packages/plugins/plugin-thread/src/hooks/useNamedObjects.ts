//
// Copyright 2026 DXOS.org
//

import { useEffect, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { type Channel, type Thread } from '@dxos/types';
import { type NamedObject } from '@dxos/ui-editor';

import { ThreadCapabilities } from '#types';

const NONE: readonly NamedObject[] = [];

/** The objects a chat's messages name, from every plugin that finds them. */
export const useNamedObjects = (chat: Channel.Channel | Thread.Thread | undefined): readonly NamedObject[] => {
  const providers = Hooks.useCapabilities(ThreadCapabilities.NamedObjects);
  const [objects, setObjects] = useState(NONE);
  useEffect(() => {
    if (!chat) {
      return;
    }
    const found = new Map<ThreadCapabilities.NamedObjectsProvider, readonly NamedObject[]>();
    const unsubscribes = providers.map((provider) =>
      provider.subscribe(chat, (next) => {
        found.set(provider, next);
        const merged = [...found.values()].flat();
        // Kept when nothing changed, since a new array draws every message again.
        setObjects((previous) => (JSON.stringify(previous) === JSON.stringify(merged) ? previous : merged));
      }),
    );
    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      setObjects(NONE);
    };
  }, [providers, chat]);

  return objects;
};
