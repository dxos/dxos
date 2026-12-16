//
// Copyright 2024 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import React, { useMemo } from 'react';

import type * as Script from '@dxos/compute/Script';
import {
  type ActionGraphProps,
  ActionToolbar,
  type ActionToolbarProps,
  createGapSeparator,
  useMenuActions,
} from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';

import {
  type CreateDeployOptions,
  type InvokeScript,
  type ScriptToolbarStateStore,
  createDeploy,
  createFormat,
  createRun,
  createTemplateSelect,
  useDeployDeps,
} from '#hooks';

import { ScriptNamespace } from '../../namespace.ts';

export type ScriptToolbarProps = Pick<ActionToolbarProps, 'attendableId'> & {
  script: Script.Script;
  state: ScriptToolbarStateStore;
  /** Runs the script once; the Run once action is shown only when given. */
  invoke?: InvokeScript;
};

export const ScriptToolbar = Util.composable<HTMLDivElement, ScriptToolbarProps>(
  ({ script, attendableId, role, state, invoke, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(ScriptNamespace.key);
    const options = useDeployDeps({ script });
    const menuCreator = useMemo(
      () => createToolbarActions({ state, script, t, invoke, ...options }),
      [state, script, options, t, invoke],
    );
    const menuActions = useMenuActions(menuCreator);

    return (
      <ActionToolbar {...menuActions} attendableId={attendableId} {...Util.composableProps(props)} ref={forwardedRef} />
    );
  },
);

const createToolbarActions = ({
  state,
  script,
  invoke,
  ...options
}: CreateDeployOptions & { invoke?: InvokeScript }): Atom.Atom<ActionGraphProps> =>
  Atom.make((get) => {
    // Subscribe to state changes.
    get(state.atom);
    const templateSelect = createTemplateSelect(script);
    const format = createFormat(script);
    const gap = createGapSeparator();
    const run = invoke ? createRun({ state, script, invoke }) : { nodes: [], edges: [] };
    const deploy = createDeploy({ state, script, ...options });
    const groups = [templateSelect, format, gap, run, deploy];
    return { nodes: groups.flatMap(({ nodes }) => nodes), edges: groups.flatMap(({ edges }) => edges) };
  });
