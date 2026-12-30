//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import type * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as AppNodeMatcher from '@dxos/app-toolkit/AppNodeMatcher';
import { Obj } from '@dxos/echo';
import * as Position from '@dxos/util/Position';

import {
  OBJECTS_COMPANION,
  OBJECTS_COMPANION_DATA,
  SCHEMA_COMPANION,
  SCHEMA_COMPANION_DATA,
  SPACE_EXPLORER_NODE_TYPE,
  SPACE_EXPLORER_SEGMENT,
} from '../constants.ts';
import { ExplorerNamespace } from '../namespace.ts';

// A singleton: a label built again on each evaluation makes the graph emit the node again, which mounts its article again.
const SPACE_EXPLORER_LABEL = ['space-explorer.label', { ns: ExplorerNamespace.key }] as const;

/** The schema and the object browser, as companions of a node; `space` is for a node that no object backs. */
const makeBrowserCompanions = (space?: unknown): AppGraphNode.NodeArg<string>[] =>
  [
    AppNode.makeCompanion({
      variant: SCHEMA_COMPANION,
      label: ['schema-companion.label', { ns: ExplorerNamespace.key }],
      icon: 'ph--tree-structure--regular',
      data: SCHEMA_COMPANION_DATA,
      position: Position.last,
    }),
    AppNode.makeCompanion({
      variant: OBJECTS_COMPANION,
      label: ['object-companion.label', { ns: ExplorerNamespace.key }],
      icon: 'ph--columns--regular',
      data: OBJECTS_COMPANION_DATA,
      position: Position.last,
    }),
  ].map((companion) => (space ? { ...companion, properties: { ...companion.properties, space } } : companion));

/**
 * Offers the schema and object browsers as companions of any ECHO object and of a space's explorer, and a
 * "Neighborhood" companion on any ECHO object. The matched node is passed through as the
 * companion's `companionTo` (the active node), which the surface renders as an ego-centric graph.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const extensions = yield* Effect.all([
      // An explorer of the whole space, which needs no Graph object to be created first.
      AppGraphBuilder.createExtension({
        id: 'spaceExplorer',
        position: Position.first,
        url: { key: SPACE_EXPLORER_SEGMENT, kind: 'singleton', path: [] },
        match: AppNodeMatcher.whenSpace,
        connector: (space) =>
          Effect.succeed([
            {
              id: SPACE_EXPLORER_SEGMENT,
              type: SPACE_EXPLORER_NODE_TYPE,
              data: SPACE_EXPLORER_NODE_TYPE,
              properties: {
                label: SPACE_EXPLORER_LABEL,
                icon: 'ph--graph--regular',
                iconHue: 'emerald',
                testId: 'explorerPlugin.spaceExplorer',
                position: Position.first,
                draggable: false,
                droppable: false,
                space,
              },
            } satisfies AppGraphNode.NodeArg<typeof SPACE_EXPLORER_NODE_TYPE>,
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'browserCompanions',
        relation: AppNode.companion,
        match: (node) =>
          Obj.isObject(node.data) || node.type === SPACE_EXPLORER_NODE_TYPE ? Option.some(node) : Option.none(),
        connector: (node) =>
          Effect.succeed(
            makeBrowserCompanions(node.type === SPACE_EXPLORER_NODE_TYPE ? node.properties.space : undefined),
          ),
      }),
      AppGraphBuilder.createExtension({
        id: 'neighborhoodCompanion',
        relation: AppNode.companion,
        match: AppNodeMatcher.whenEchoObjectMatches,
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: 'neighborhood',
              label: ['neighborhood-companion.label', { ns: ExplorerNamespace.key }],
              icon: 'ph--share-network--regular',
              data: 'neighborhood',
              position: Position.last,
            }),
          ]),
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
