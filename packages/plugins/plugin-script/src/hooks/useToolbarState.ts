//
// Copyright 2025 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import { useMemo } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';

import { type DeployState } from './deploy.ts';

/** What the last "Run once" printed, and whether the script failed. */
export type ScriptRunResult = { output: string; failed: boolean };

export type ScriptToolbarState = Partial<DeployState> & {
  running?: boolean;
  result?: ScriptRunResult;
};

export type ScriptToolbarStateStore = {
  atom: Atom.Writable<ScriptToolbarState>;
  get value(): ScriptToolbarState;
  update: (updater: (current: ScriptToolbarState) => ScriptToolbarState) => void;
  set: <K extends keyof ScriptToolbarState>(key: K, value: ScriptToolbarState[K]) => void;
};

export const useToolbarState = (initialState: ScriptToolbarState = {}): ScriptToolbarStateStore => {
  const registry = Hooks.useCapability(Capabilities.AtomRegistry);
  const atom = useMemo(() => Atom.make<ScriptToolbarState>(initialState), []);

  return useMemo(
    () => ({
      atom,
      get value() {
        return registry.get(atom);
      },
      update: (updater: (current: ScriptToolbarState) => ScriptToolbarState) => {
        registry.set(atom, updater(registry.get(atom)));
      },
      set: <K extends keyof ScriptToolbarState>(key: K, v: ScriptToolbarState[K]) => {
        registry.set(atom, { ...registry.get(atom), [key]: v });
      },
    }),
    [atom, registry],
  );
};
