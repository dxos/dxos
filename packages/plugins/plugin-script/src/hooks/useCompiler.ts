//
// Copyright 2025 DXOS.org
//

import { useEffect } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import * as EffectEx from '@dxos/effect/EffectEx';

import { ScriptCapabilities, ScriptEvents } from '#types';

import type { Compiler } from '../compiler/index.ts';

/**
 * Asynchronously sets up the compiler and returns it.
 * @returns The compiler instance or undefined if it is not ready.
 */
export const useCompiler = (): Compiler | undefined => {
  const manager = PluginManagerProvider.usePluginManager();
  useEffect(() => {
    // Detached: the plugin manager interrupts activation when it shuts down under a mounted editor, which is not an
    // error; a real failure still surfaces.
    EffectEx.runDetached(manager.activate(ScriptEvents.SetupCompiler));
  }, [manager]);
  const [compiler] = Hooks.useCapabilities(ScriptCapabilities.Compiler);
  return compiler;
};
