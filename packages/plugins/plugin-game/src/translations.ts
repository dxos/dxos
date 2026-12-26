//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { Game } from '#types';

import { GameNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Game.Game)]: {
        'typename.label': 'Game',
        'typename.label_zero': 'Games',
        'typename.label_one': 'Game',
        'typename.label_other': 'Games',
        'object-name.placeholder': 'New game',
        'add-object.label': 'Add game',
        'rename-object.label': 'Rename game',
        'delete-object.label': 'Delete game',
        'object-deleted.label': 'Game deleted',
      },
      [GameNamespace.key]: {
        'plugin.name': 'Game',
        'create-panel.variant.label': 'Select variant',
        'create-panel.variant.placeholder': 'Search variants...',
        'create-panel.submit.label': 'Create',
        'create-panel.continue.label': 'Continue',
        'unsupported-variant.title': 'Nothing here can open this game',
      },
    },
  },
] as const satisfies Theme.Resource[];
