//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import { type SpaceId } from '@dxos/keys';

import { OpenAlexNamespace } from '../namespace.ts';
import type * as Settings from './Settings.ts';

/** What the plugin is made with. */
export type PluginOptions = {
  /** Answers the requests in place of the network, for a story or a test. */
  fetch?: (request: Request) => Promise<Response>;
};

export const SettingsAtom = Capability.makeSingleton<Atom.Writable<Settings.Settings>>()(
  `${OpenAlexNamespace.key}.capability.settings`,
);

/** The spaces the catalog is mounted into. */
export const Mounted = Capability.makeSingleton<Atom.Atom<readonly SpaceId[]>>()(
  `${OpenAlexNamespace.key}.capability.mounted`,
);
