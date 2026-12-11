//
// Copyright 2026 DXOS.org
//

import { BitcoinNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [BitcoinNamespace.key]: {
        'plugin.name': 'Bitcoin',
        'add-account.label': 'Add Bitcoin account',
        'add-account-dialog.title': 'Add Bitcoin account',
        'add-account-dialog.description':
          'Watch-only: enter public addresses or an xpub, never a private key or seed phrase. The balance and history are read from the public chain.',
        'add-account-submit.label': 'Add and sync',
        'add-account-error.label': 'Could not add the account',
        'sync.label': 'Sync Bitcoin',
        'sync-done.label': 'Bitcoin synced',
        'sync-error.label': 'Bitcoin sync failed',
      },
    },
  },
];
