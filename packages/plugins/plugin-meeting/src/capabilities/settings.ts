//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import * as KvsStore from '@dxos/effect/KvsStore';

import { MeetingCapabilities, Settings } from '#types';

import { MeetingNamespace } from '../namespace.ts';

// Meeting does NOT contribute `AppCapabilities.Settings`: its settings are for development and for the app's build
// (`Settings.MeetingOptions`), not a choice for users. The store also fires the settings activation event that
// gates `CallExtension`.
export default Capability.makeModule((options: Settings.MeetingOptions) =>
  Effect.sync(() => {
    const storedAtom = KvsStore.make({
      key: MeetingNamespace.key,
      schema: Settings.Settings,
      defaultValue: () => ({}),
    });

    // Filled in on read rather than stored, so a build that changes its defaults reaches a user who has settings already.
    const settingsAtom = Atom.writable(
      (get) => Settings.withDefaults(get(storedAtom), options),
      (context, settings: Settings.Settings) => context.set(storedAtom, settings),
    );

    return Capability.contribute(MeetingCapabilities.SettingsAtom, settingsAtom);
  }),
);
