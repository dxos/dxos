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
 * A module a script may import beyond the built-in ones, contributed by the plugin that owns it, so plugin-script
 * never depends on domain packages (e.g. plugin-finance contributes `@dxos/pipeline-bank`).
 */
export type ScriptModule = { readonly specifier: string; readonly load: ModuleRunner.ModuleLoader };

export const Module = Capability.make<ScriptModule>()(`${ScriptNamespace.key}.capability.module`);
