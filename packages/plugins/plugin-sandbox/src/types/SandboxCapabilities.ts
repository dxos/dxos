//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Effect from 'effect/Effect';
import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';
import type * as MachineService from '@dxos/compute/MachineService';

import { SandboxNamespace } from '../namespace.ts';
import type * as SandboxBackend from './SandboxBackend.ts';
import type * as SettingsModule from './Settings.ts';

export const Settings = Capability.makeSingleton<Atom.Writable<SettingsModule.Settings>>()(
  `${SandboxNamespace.key}.capability.settings`,
);

/**
 * Starts local sandboxes where this runtime cannot spawn processes itself — the desktop app, whose
 * webview reaches a helper process the shell starts. The effect is memoized by the contributor, so
 * it is safe to run per call.
 */
export type LocalLauncher = {
  readonly backend: Effect.Effect<SandboxBackend.Backend, MachineService.MachineError>;
};

export const LocalLauncher = Capability.makeSingleton<LocalLauncher>()(
  `${SandboxNamespace.key}.capability.localLauncher`,
);
