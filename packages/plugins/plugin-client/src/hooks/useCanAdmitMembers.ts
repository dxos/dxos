//
// Copyright 2026 DXOS.org
//

import { toPublicKey } from '@dxos/protocols/buf';
import { type Space, SpaceMember_Role, useMembers } from '@dxos/react-client/echo';
import { useIdentity } from '@dxos/react-client/halo';

/** Whether the signed-in user's role lets them bring people into the space. */
export const useCanAdmitMembers = (space: Space): boolean => {
  const members = useMembers(space.key);
  const selfKey = toPublicKey(useIdentity()?.identityKey);
  const role = members.find((member) => selfKey && toPublicKey(member.identity?.identityKey)?.equals(selfKey))?.role;
  return role === SpaceMember_Role.OWNER || role === SpaceMember_Role.ADMIN;
};
