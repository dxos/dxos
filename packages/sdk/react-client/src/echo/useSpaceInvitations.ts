//
// Copyright 2022 DXOS.org
//

import { MulticastObservable } from '@dxos/async';
import { type PublicKey } from '@dxos/client';
import { type SpaceId } from '@dxos/keys';
import { useMulticastObservable } from '@dxos/react-hooks';

import { type CancellableInvitationObservable } from '../invitations/index.ts';
import { useSpace } from './useSpaces.ts';

// TODO(wittjosiah): Currently unable to remove `PublicKey` from this api.
//  When initially joining a space that is all that is returned.
export const useSpaceInvitations = (spaceId?: SpaceId | PublicKey): CancellableInvitationObservable[] => {
  const space = useSpace(spaceId);
  return useMulticastObservable(space?.invitations ?? MulticastObservable.empty()) ?? [];
};
