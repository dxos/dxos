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
import * as AttentionCapabilities from '@dxos/plugin-attention/AttentionCapabilities';
import { Attention } from '@dxos/react-ui-attention/types';
import * as Position from '@dxos/util/Position';

import {
  DATABASE_COMPANION,
  DATABASE_COMPANION_DATA,
  EXPLORER_COMPANION,
  EXPLORER_COMPANION_DATA,
  DATABASE_NODE_TYPE,
  DATABASE_SEGMENT,
  ONTOLOGY_NODE_TYPE,
  ONTOLOGY_SEGMENT,
  OPERATIONS_COMPANION,
  OPERATIONS_COMPANION_DATA,
  SCHEMA_COMPANION,
  SCHEMA_COMPANION_DATA,
} from '../constants.ts';
import { ExplorerNamespace } from '../namespace.ts';
import { ontologyLayerAspect } from '../ontology-layer.ts';

// Singletons: a label built again on each evaluation makes the graph emit the node again, which mounts its article again.
const ONTOLOGY_LABEL = ['ontology.label', { ns: ExplorerNamespace.key }] as const;
const DATABASE_LABEL = ['database.label', { ns: ExplorerNamespace.key }] as const;

/** The companion that would show beside each node of a space what the node's own article shows. */
const OWN_COMPANION: Record<string, string> = {
  [ONTOLOGY_NODE_TYPE]: SCHEMA_COMPANION,
  [DATABASE_NODE_TYPE]: DATABASE_COMPANION,
};

/** The companions the ontology makes needless: the schema, and the operations while its lines are the operations. */
export const getOntologyOmitted = ({ layer }: { layer?: string }): string[] => [
  SCHEMA_COMPANION,
  ...(layer === 'kinetic' ? [OPERATIONS_COMPANION] : []),
];

/**
 * The schema, the object browser and the operations, as companions of a node; `space` is for a node that no object
 * backs, and `omit` has the variants of the ones that node's article makes needless.
 */
export const makeBrowserCompanions = (
  space?: unknown,
  { omit = [] }: { omit?: readonly string[] } = {},
): AppGraphNode.NodeArg<string>[] =>
  [
    AppNode.makeCompanion({
      variant: SCHEMA_COMPANION,
      label: ['schema-companion.label', { ns: ExplorerNamespace.key }],
      icon: 'ph--tree-structure--regular',
      data: SCHEMA_COMPANION_DATA,
      position: Position.last,
    }),
    AppNode.makeCompanion({
      variant: DATABASE_COMPANION,
      label: ['database-companion.label', { ns: ExplorerNamespace.key }],
      icon: 'ph--database--regular',
      data: DATABASE_COMPANION_DATA,
      position: Position.last,
    }),
    AppNode.makeCompanion({
      variant: OPERATIONS_COMPANION,
      label: ['operations-companion.label', { ns: ExplorerNamespace.key }],
      icon: 'ph--function--regular',
      data: OPERATIONS_COMPANION_DATA,
      position: Position.last,
    }),
  ]
    .filter((companion) => !omit.some((variant) => companion.id === Attention.linkedSegment(variant)))
    .map((companion) => (space ? { ...companion, properties: { ...companion.properties, space } } : companion));

/** The graph of an object's neighbours, as a companion of that object. */
export const makeExplorerCompanion = (): AppGraphNode.NodeArg<string> =>
  AppNode.makeCompanion({
    variant: EXPLORER_COMPANION,
    label: ['explorer-companion.label', { ns: ExplorerNamespace.key }],
    icon: 'ph--share-network--regular',
    data: EXPLORER_COMPANION_DATA,
    position: Position.last,
  });

/**
 * Offers the schema and object browsers as companions of any ECHO object and of a space's own nodes, and a
 * "Neighborhood" companion on any ECHO object. The matched node is passed through as the
 * companion's `companionTo` (the active node), which the surface renders as an ego-centric graph.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const viewStateCapabilityAtom = yield* Capability.atom(AttentionCapabilities.ViewState);
    const extensions = yield* Effect.all([
      // The ontology and the database of the whole space, which need no object to be created first.
      AppGraphBuilder.createExtension({
        id: 'ontology',
        position: Position.first,
        url: { key: ONTOLOGY_SEGMENT, kind: 'singleton', path: [] },
        match: AppNodeMatcher.whenSpace,
        connector: (space) =>
          Effect.succeed([
            {
              id: ONTOLOGY_SEGMENT,
              type: ONTOLOGY_NODE_TYPE,
              data: ONTOLOGY_NODE_TYPE,
              properties: {
                label: ONTOLOGY_LABEL,
                icon: 'ph--tree-structure--regular',
                iconHue: 'emerald',
                testId: 'explorerPlugin.ontology',
                position: Position.first,
                draggable: false,
                droppable: false,
                space,
              },
            } satisfies AppGraphNode.NodeArg<typeof ONTOLOGY_NODE_TYPE>,
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'spaceExplorer',
        position: Position.first,
        url: { key: DATABASE_SEGMENT, kind: 'singleton', path: [] },
        match: AppNodeMatcher.whenSpace,
        connector: (space) =>
          Effect.succeed([
            {
              id: DATABASE_SEGMENT,
              type: DATABASE_NODE_TYPE,
              data: DATABASE_NODE_TYPE,
              properties: {
                label: DATABASE_LABEL,
                icon: 'ph--graph--regular',
                iconHue: 'emerald',
                testId: 'explorerPlugin.spaceExplorer',
                position: Position.first,
                draggable: false,
                droppable: false,
                space,
              },
            } satisfies AppGraphNode.NodeArg<typeof DATABASE_NODE_TYPE>,
          ]),
      }),
      AppGraphBuilder.createExtension({
        id: 'browserCompanions',
        relation: AppNode.companion,
        match: (node) => (Obj.isObject(node.data) || node.type in OWN_COMPANION ? Option.some(node) : Option.none()),
        connector: (node, get) => {
          if (!(node.type in OWN_COMPANION)) {
            return Effect.succeed(makeBrowserCompanions());
          }
          if (node.type !== ONTOLOGY_NODE_TYPE) {
            return Effect.succeed(makeBrowserCompanions(node.properties.space, { omit: [OWN_COMPANION[node.type]] }));
          }
          // The lines are this viewer's choice, kept where the article reads it, so the companions follow the article.
          const [viewState] = get(viewStateCapabilityAtom);
          const view = viewState ? get(viewState.atom(ontologyLayerAspect, node.id)) : {};
          return Effect.succeed(makeBrowserCompanions(node.properties.space, { omit: getOntologyOmitted(view) }));
        },
      }),
      AppGraphBuilder.createExtension({
        id: 'explorerCompanion',
        relation: AppNode.companion,
        match: AppNodeMatcher.whenEchoObjectMatches,
        connector: () => Effect.succeed([makeExplorerCompanion()]),
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);
