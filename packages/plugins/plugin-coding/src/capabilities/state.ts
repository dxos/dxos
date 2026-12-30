//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as KvsStore from '@dxos/effect/KvsStore';

import { CodingCapabilities, State } from '#types';

/** Where plugin-claude kept the folders before projects carried them; changing it would orphan them. */
const STATE_KEY = 'org.dxos.plugin.code.state';

export default Capability.makeModule(() =>
  Effect.sync(() => {
    const stateAtom = KvsStore.make({
      key: STATE_KEY,
      schema: State.State,
      defaultValue: () => ({}),
    });

    return Capability.contribute(CodingCapabilities.State, stateAtom);
  }),
);
