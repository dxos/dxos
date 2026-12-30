//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

import { CodingNamespace } from './namespace.ts';

/** The plugin's strings, by language. */
export const translations = [
  {
    'en-US': {
      [CodingNamespace.key]: {
        'plugin.name': 'Coding',
        'software-config.label': 'Software',
        'working-folder.label': 'Working folder on this device',
        'working-folder.description':
          "Where the agent's shell and file tools run. A chat with no folder on any device uses its project's code folder.",
      },
    },
  },
] as const satisfies Theme.Resource[];
