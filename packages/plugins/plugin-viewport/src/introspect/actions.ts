//
// Copyright 2026 DXOS.org
//

import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';

import type * as ViewportService from '../types/ViewportService.ts';
import { type Translate } from './translate.ts';

const OPERATION_DXN = /dxn:[^/]+/;

/** Summarizes action nodes; an action id embeds the operation DXN it invokes. */
export const summarizeActions = (
  actions: readonly AppGraphNode.Node[],
  translate: Translate,
): ViewportService.Action[] =>
  actions.map((item) => {
    const properties = item.properties ?? {};
    return {
      id: item.id,
      label: translate(properties.label),
      icon: typeof properties.icon === 'string' ? properties.icon : undefined,
      disabled: typeof properties.disabled === 'boolean' ? properties.disabled : undefined,
      operation: item.id.match(OPERATION_DXN)?.[0],
      group: AppGraphNode.isActionGroup(item) ? true : undefined,
    };
  });

/** Flattens a node's actions with one level of group expansion — what a menu would show. */
export const collectActions = (
  getActions: (id: string) => readonly AppGraphNode.Node[],
  translate: Translate,
  nodeId: string,
): ViewportService.Action[] => {
  const out: ViewportService.Action[] = [];
  const walk = (items: readonly AppGraphNode.Node[], depth: number) => {
    for (const item of items) {
      out.push(...summarizeActions([item], translate));
      if (AppGraphNode.isActionGroup(item) && depth < 1) {
        walk(getActions(item.id), depth + 1);
      }
    }
  };
  walk(getActions(nodeId), 0);
  return out;
};

/** {@link collectActions} over a live graph. */
export const collectGraphActions = (graph: AppGraph.BaseGraph, translate: Translate, nodeId: string) =>
  collectActions((id) => AppGraph.getActions(graph, id), translate, nodeId);
