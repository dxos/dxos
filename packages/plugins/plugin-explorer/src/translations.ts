//
// Copyright 2023 DXOS.org
//

import { Type } from '@dxos/echo';
import { translations as hypercubeTranslations } from '@dxos/react-ui-explorer/translations';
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
        'type-scope.label': 'Types',
        'type-scope.populated.label': 'Types with objects',
        'type-scope.user.label': 'User types',
        'type-scope.all.label': 'All types',
        'schema.empty.message': 'No types',
        'schema.search.placeholder': 'Search types',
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
        'schema.object-count.label_one': '{{count}} object',
        'schema.object-count.label_other': '{{count}} objects',
        'schema.browse.label': 'Browse objects',
        'schema.missing-type.label': 'Not in this set of types',
        'schema.more-fields.label': '+{{count}} more',
        'object-card.refs.label': 'References',
        'object-card.any-type.label': 'Any type',
        'object-card.source.label': 'Source',
        'object-card.target.label': 'Target',
        'object-card.open.label': 'Open object',
        'object-card.star.label': 'Star',
        'object-card.unstar.label': 'Remove star',
        'column-browser.label': 'Browser',
        'column-browser.type.label': 'Show',
        'column-browser.type.placeholder': 'Select a type',
        'column-browser.search.placeholder': 'Search',
        'column-browser.group.types.label': 'Types',
        'column-browser.group.refs.label': 'References',
        'column-browser.group.incoming.label': 'Referenced by',
        'column-browser.group.relations.label': 'Relations',
        'column-browser.incoming.label': '{{type}} via {{property}}',
        'column-browser.count.label_one': '{{count}} object',
        'column-browser.count.label_other': '{{count}} objects',
        'column-browser.truncated.message': 'Showing the first {{count}}',
        'column-browser.searched.message': 'Searched the first {{count}} only',
        'column-browser.missing.message': '{{count}} could not be read',
        'column-browser.partial.message': 'Some could not be read',
        'column-browser.partial-reason.message': 'Some could not be read: {{reason}}',
        'column-browser.failed-reason.message': 'This list cannot be read: {{reason}}',
        'column-browser.failed.message': 'This list cannot be read: its source does not support it, or did not answer.',
        'column-browser.loading.message': 'Loading…',
        'column-browser.empty.message': 'No objects',
        'column-browser.unselected.message': 'Select an item',
      },
    },
  },
  ...hypercubeTranslations,
  ...queryTranslations,
] as const satisfies Theme.Resource[];
