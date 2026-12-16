//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { Flow } from '#types';

import { AutocueNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Flow.Flow)]: {
        'typename.label': 'Flow',
        'typename.label_zero': 'Flows',
        'typename.label_one': 'Flow',
        'typename.label_other': 'Flows',
        'object-name.placeholder': 'New flow',
        'add-object.label': 'Add flow',
        'rename-object.label': 'Rename flow',
        'delete-object.label': 'Delete flow',
        'object-deleted.label': 'Flow deleted',
      },
      [AutocueNamespace.key]: {
        'plugin.name': 'Autocue',
        'no-url.message': 'Set the URL of an autocue bundle (e.g. https://dx.pub/demo/<slug>/) to play it.',
        'loading.message': 'Loading the bundle…',
        'load-error.message': 'Could not load the bundle: {{error}}',
        'companion.label': 'Autocue',
      },
    },
  },
] as const satisfies Theme.Resource[];
