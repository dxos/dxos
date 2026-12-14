//
// Copyright 2026 DXOS.org
//

import type * as Script from '@dxos/compute/Script';
import { Obj, Ref } from '@dxos/echo';
import { type SpaceId } from '@dxos/keys';
import { type ActionGraphProps, createMenuAction } from '@dxos/react-ui-menu';

import { ScriptNamespace } from '../namespace.ts';
import { RunScript } from '../skills/functions/definitions.ts';
import { type ScriptRunResult, type ScriptToolbarStateStore } from './useToolbarState.ts';

/** Invokes `RunScript` the way `Hooks.useOperationInvoker().invokePromise` does. */
export type InvokeScript = (
  operation: typeof RunScript,
  input: { script: Ref.Ref<Script.Script> },
  options: { spaceId?: SpaceId },
) => Promise<{ data?: { output: string; error?: string }; error?: Error }>;

export type CreateRunOptions = {
  state: ScriptToolbarStateStore;
  script: Script.Script;
  invoke: InvokeScript;
};

/** The toolbar's "Run once" action: runs the script's current text in this app, against its space. */
export const createRun = ({ state, script, invoke }: CreateRunOptions): ActionGraphProps => {
  const running = state.value.running ?? false;
  const runAction = createMenuAction(
    'run',
    async () => {
      state.set('running', true);
      const spaceId = Obj.getDatabase(script)?.spaceId;
      const { data, error } = await invoke(RunScript, { script: Ref.make(script) }, { spaceId });
      const result: ScriptRunResult =
        error !== undefined
          ? { output: error.message, failed: true }
          : { output: data?.output ?? '', failed: data?.error !== undefined };
      state.update((current) => ({ ...current, running: false, result }));
    },
    {
      label: ['run-once.label', { ns: ScriptNamespace.key }],
      icon: running ? 'ph--spinner-gap--regular' : 'ph--play--regular',
      disabled: running,
      classNames: running ? '[&_svg]:animate-spin' : '',
      testId: 'script.run',
    },
  );

  return {
    nodes: [runAction],
    edges: [{ source: 'root', target: 'run', relation: 'child' }],
  };
};
