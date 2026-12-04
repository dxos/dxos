//
// Copyright 2023 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-menu';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'toolbar-overflow.menu': 'More',
        'radial-menu.label': 'Menu',
        'radial-menu.back': 'Back',
        'radial-menu.close': 'Close',
      },
    },
  },
] as const satisfies Theme.Resource[];
