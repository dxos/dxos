//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';

import { SpaceCapabilities, SpaceOperation } from '#types';

const handler: Operation.WithHandler<typeof SpaceOperation.StartFollowingPeer> = SpaceOperation.StartFollowingPeer.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ spaceId, identityKey }) {
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      const ephemeralAtom = yield* Capability.get(SpaceCapabilities.EphemeralState);
      registry.update(ephemeralAtom, (state) => ({ ...state, following: { spaceId, identityKey } }));
    }),
  ),
);

export default handler;
