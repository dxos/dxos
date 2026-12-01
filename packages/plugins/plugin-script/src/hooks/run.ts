//
// Copyright 2026 DXOS.org
//

import type * as Operation from '@dxos/compute/Operation';
import { Entity } from '@dxos/echo';
import { type SpaceId } from '@dxos/keys';
import { type ActionGraphProps, createMenuAction } from '@dxos/react-ui-menu';

import { Script } from '#types';

import { ScriptNamespace } from '../namespace.ts';
import { type ScriptRunResult, type ScriptToolbarStateStore } from './useToolbarState.ts';

/** Invokes an operation the way `Hooks.useOperationInvoker().invokePromise` does. */
export type InvokeScript = (
  operation: Operation.ScriptDefinition<unknown, Operation.ScriptResult>,
  input: undefined,
  options: { spaceId?: SpaceId },
) => Promise<{ data?: { output: string; error?: string }; error?: Error }>;

export type CreateRunOptions = {
  state: ScriptToolbarStateStore;
  script: Script.Script;
  invoke: InvokeScript;
};

/** The toolbar's "Run once" action: runs the script in this app, against its space. */
export const createRun = ({ state, script, invoke }: CreateRunOptions): ActionGraphProps => {
  const running = state.value.running ?? false;
  const runAction = createMenuAction(
    'run',
    async () => {
      state.set('running', true);
      // The script is an operation, so it runs as itself, with the text it holds now.
      const { data, error } = await invoke(script, undefined, { spaceId: Entity.getDatabase(script)?.spaceId });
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
