//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { OpenAlexNamespace } from './namespace.ts';
import * as Work from './types/Work.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Work.Work)]: {
        'typename.label': 'Work',
        'typename.label_zero': 'Works',
        'typename.label_one': 'Work',
        'typename.label_other': 'Works',
        'object-name.placeholder': 'New work',
      },
      [OpenAlexNamespace.key]: {
        'plugin.name': 'OpenAlex',
        'settings-enabled.label': 'Show OpenAlex in spaces',
        'settings-apiKey.label': 'API key',
      },
    },
  },
] as const satisfies Theme.Resource[];
