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
  // With the chat they were found for, as another chat's are never shown, not even in the first render after a switch.
  const [found, setFound] = useState<{ chat?: Channel.Channel | Thread.Thread; objects: readonly NamedObject[] }>({
    objects: NONE,
  });
  useEffect(() => {
    if (!chat) {
      return;
    }
    const byProvider = new Map<ThreadCapabilities.NamedObjectsProvider, readonly NamedObject[]>();
    const unsubscribes = providers.map((provider) =>
      provider.subscribe(chat, (next) => {
        byProvider.set(provider, next);
        const objects = [...byProvider.values()].flat();
        // Kept when nothing changed, since a new array draws every message again.
        setFound((previous) =>
          previous.chat === chat && JSON.stringify(previous.objects) === JSON.stringify(objects)
            ? previous
            : { chat, objects },
        );
      }),
    );
    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      setFound({ objects: NONE });
    };
  }, [providers, chat]);

  return found.chat === chat ? found.objects : NONE;
};
