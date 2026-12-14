//
// Copyright 2023 DXOS.org
//

import { type Shell } from '@dxos/client';

import { useClient } from './useClient.ts';

/**
 * Helper hook to access the shell.
 */
export const useShell = (): Shell => {
  const client = useClient();
  return client.shell;
};
