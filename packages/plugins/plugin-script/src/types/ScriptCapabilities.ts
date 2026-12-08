//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type * as Atom from 'effect/reactivity/Atom';

import * as Capability from '@dxos/app-framework/Capability';

import { type Compiler as CompilerType } from '../compiler/index.ts';
import { ScriptNamespace } from '../namespace.ts';
import type * as ModuleRunner from '../runtime/ModuleRunner.ts';

// Inline import to avoid `Settings` namespace alias colliding with the
// `Settings` capability export below.
export const Settings = Capability.makeSingleton<Atom.Writable<import('./Settings.ts').Settings>>()(
  `${ScriptNamespace.key}.capability.settings`,
);
export const Compiler = Capability.makeSingleton<CompilerType>()(`${ScriptNamespace.key}.capability.compiler`);

/**
 * Modules an app adds to what its scripts may import, keyed by specifier, beside the ones this plugin serves. For a
 * package this plugin cannot depend on, such as an unpublished one the app ships.
 */
export const Modules = Capability.make<Readonly<Record<string, ModuleRunner.ModuleLoader>>>()(
  `${ScriptNamespace.key}.capability.modules`,
);
