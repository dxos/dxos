//
// Copyright 2026 DXOS.org
//

import { EthereumNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [EthereumNamespace.key]: {
        'plugin.name': 'Ethereum',
        'add-account.label': 'Add Ethereum account',
        'add-account-dialog.title': 'Add Ethereum account',
        'add-account-dialog.description':
          'Watch-only: enter public addresses, never a private key or seed phrase. Balances and history are read from a public block explorer.',
        'add-account-submit.label': 'Add and sync',
        'add-account-error.label': 'Could not add the account',
        'sync.label': 'Sync Ethereum',
        'sync-done.label': 'Ethereum synced',
        'sync-error.label': 'Ethereum sync failed',
      },
    },
  },
];
