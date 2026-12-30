//
// Copyright 2023 DXOS.org
//

import { Type } from '@dxos/echo';
import { translations as explorerTranslations } from '@dxos/react-ui-explorer/translations';
import { translations as queryTranslations } from '@dxos/react-ui-query/translations';
import type * as Theme from '@dxos/react-ui/Theme';

import { Graph } from '#types';

import { ExplorerNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Graph.Graph)]: {
        'typename.label': 'Explorer',
        'typename.label_zero': 'Explorers',
        'typename.label_one': 'Explorer',
        'typename.label_other': 'Explorers',
        'object-name.placeholder': 'New explorer',
        'add-object.label': 'Add explorer',
        'rename-object.label': 'Rename explorer',
        'delete-object.label': 'Delete explorer',
        'object-deleted.label': 'Explorer deleted',
      },
      [ExplorerNamespace.key]: {
        'plugin.name': 'Explorer',
        'space-explorer.label': 'Explorer',
        'object-title.label': 'Title',
        'neighborhood-companion.label': 'Graph',
        'depth.label_one': '{{count}} hop',
        'depth.label_other': '{{count}} hops',
        'view.force.label': 'Force-directed',
        'view.cluster.label': 'Radial',
        'view.bundle.label': 'Connections',
        'view.plexus.label': 'Plexus',
        'view.lattice.label': 'Lattice',
        'view.swarm.label': 'Swarm',
        'view.hypercube.label': 'Hypercube',
        'view.schema.label': 'Ontology',
        'view.browser.label': 'Browser',
        'view.label': 'View',
        'schema.detailed.label': 'Show fields',
        'type-scope.label': 'Types',
        'type-scope.populated.label': 'Types with objects',
        'type-scope.user.label': 'User types',
        'type-scope.all.label': 'All types',
        'schema.search.placeholder': 'Search types',
        'search.reset.label': 'Clear search',
        'operations.title': '{{type}} operations',
        'operations.empty.message': 'No operations',
        'operations.input.label': 'in',
        'operations.resize.label': 'Resize the operation detail',
        'operations.output.label': 'out',
        'operations.inputs.label': 'Input',
        'operations.key.label': 'Key',
        'operations.plugin.label': 'Plugin',
        'operations.outputs.label': 'Output',
        'home.label': 'Home',
        'swap.label': 'Swap with companion',
        'schema-companion.label': 'Schema',
        'schema-companion.type.label': 'Type',
        'schema-companion.type.placeholder': 'Select a type',
        'object-companion.label': 'Objects',
        'object-companion.columns.label': 'Columns',
        'object-companion.hypercube.label': 'Hypercube',
      },
    },
  },
  ...explorerTranslations,
  ...queryTranslations,
] as const satisfies Theme.Resource[];
