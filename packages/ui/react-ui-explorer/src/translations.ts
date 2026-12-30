//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-explorer';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'ancestors.label': 'Objects that point here',
        'focus.label': 'Focused objects',
        'descendants.label': 'Objects this points to',
        'reference.label': 'Reference',
        'relation.label': 'Relation',
        'objects.label': 'Objects',
        'schema.empty.message': 'No types',
        'schema.object-count.label_one': '{{count}} object',
        'schema.object-count.label_other': '{{count}} objects',
        'schema.browse.label': 'Browse objects',
        'schema.more-fields.label': '+{{count}} more',
        'object-card.refs.label': 'References',
        'object-card.any-type.label': 'Any type',
        'object-card.source.label': 'Source',
        'object-card.target.label': 'Target',
        'object-card.open.label': 'Open object',
        'object-card.star.label': 'Star',
        'object-card.unstar.label': 'Remove star',
        'object-browser.label': 'Browser',
        'object-browser.type.label': 'Show',
        'object-browser.type.placeholder': 'Select a type',
        'object-browser.search.placeholder': 'Search',
        'object-browser.group.types.label': 'Types',
        'object-browser.group.refs.label': 'References',
        'object-browser.group.incoming.label': 'Referenced by',
        'object-browser.group.relations.label': 'Relations',
        'object-browser.incoming.label': '{{type}} via {{property}}',
        'object-browser.count.label_one': '{{count}} object',
        'object-browser.count.label_other': '{{count}} objects',
        'object-browser.truncated.message': 'Showing the first {{count}}',
        'object-browser.searched.message': 'Searched the first {{count}} only',
        'object-browser.missing.message': '{{count}} could not be read',
        'object-browser.partial.message': 'Some could not be read',
        'object-browser.partial-reason.message': 'Some could not be read: {{reason}}',
        'object-browser.failed-reason.message': 'This list cannot be read: {{reason}}',
        'object-browser.failed.message': 'This list cannot be read: its source does not support it, or did not answer.',
        'object-browser.loading.message': 'Loading…',
        'object-browser.empty.message': 'No objects',
        'object-browser.unselected.message': 'Select an item',
        'object-browser.previous.label': 'Previous column',
        'object-browser.next.label': 'Next column',
        'object-browser.position.label': 'Column {{index}} of {{count}}',
        'schema.incoming.label': 'Referenced by',
        'schema.outgoing.label': 'References',
        'search.reset.label': 'Clear search',
      },
    },
  },
] as const satisfies Theme.Resource[];
