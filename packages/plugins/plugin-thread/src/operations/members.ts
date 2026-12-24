//
// Copyright 2026 DXOS.org
//

import { type Space } from '@dxos/client/echo';
import { toPublicKey } from '@dxos/protocols/buf';
import { SpaceMember_Role } from '@dxos/protocols/buf/dxos/halo/credentials_pb';

import { getAuthorName } from '../util.ts';

export type Member = { did: string; name?: string; removed: boolean };

/** The people of a space by the name chats show, those who have left it included: their messages stay. */
export const getMembers = (space: Space): Member[] =>
  space.members.get().flatMap(({ role, identity }) => {
    const name = getAuthorName({
      displayName: identity?.profile?.displayName,
      identityKey: toPublicKey(identity?.identityKey)?.toHex(),
    });
    return identity?.did ? [{ did: identity.did, name, removed: role === SpaceMember_Role.REMOVED }] : [];
  });
