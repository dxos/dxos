//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Operation from '@dxos/compute/Operation';

import { SpaceCapabilities, SpaceOperation } from '#types';

import { getPeerFocus, goToPeerFocus } from '../util/index.ts';

const handler: Operation.WithHandler<typeof SpaceOperation.NavigateToPeer> = SpaceOperation.NavigateToPeer.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ spaceId, identityKey }) {
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      const { viewersByObject, peerDecks } = registry.get(yield* Capability.get(SpaceCapabilities.EphemeralState));
      // The object their most recently moved session attends.
      const focus = getPeerFocus(viewersByObject, spaceId, identityKey, Date.now());
      if (!focus) {
        return;
      }

      const { active } = registry.get(yield* Capability.get(AppCapabilities.Layout));
      const locators = yield* Capability.getAll(AppCapabilities.Locator);
      yield* goToPeerFocus({ spaceId, identityKey, focus, active, peerDecks, locators });
    }),
  ),
);

export default handler;
