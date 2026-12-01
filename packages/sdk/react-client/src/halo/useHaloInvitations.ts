//
// Copyright 2022 DXOS.org
//

import { useMulticastObservable } from '@dxos/react-hooks';

import { useClient } from '../client/index.ts';
import { type CancellableInvitationObservable } from '../invitations/index.ts';

export const useHaloInvitations = (): CancellableInvitationObservable[] => {
  const client = useClient();
  return useMulticastObservable(client.halo.invitations);
};
