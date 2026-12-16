//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as KvsStore from '@dxos/effect/KvsStore';

import { MeetingCapabilities, Settings } from '#types';

import { MeetingNamespace } from '../namespace.ts';

// Meeting does NOT contribute `AppCapabilities.Settings`: its one setting, where the participant process runs, is for
// development (the stories set it), not a choice for users. The store also fires the settings activation event that
// gates `CallExtension`.
export default Capability.makeModule(() =>
  Effect.sync(() => {
    const settingsAtom = KvsStore.make({
      key: MeetingNamespace.key,
      schema: Settings.Settings,
      defaultValue: () => ({}),
    });

    return Capability.contribute(MeetingCapabilities.SettingsAtom, settingsAtom);
  }),
);
