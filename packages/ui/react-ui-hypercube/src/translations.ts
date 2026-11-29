//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-hypercube';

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
      },
    },
  },
] as const satisfies Theme.Resource[];
