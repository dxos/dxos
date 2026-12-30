//
// Copyright 2026 DXOS.org
//

import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as ReadOnly from '@dxos/app-toolkit/ReadOnly';
import { type SpaceId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import { toPublicKey } from '@dxos/protocols/buf';
import { type Client } from '@dxos/react-client';
import { SpaceMember_Role } from '@dxos/react-client/echo';

/** Roles that may read a space but not change it; one not known yet is the usual member's. */
const READ_ONLY_ROLES: ReadonlySet<SpaceMember_Role> = new Set([SpaceMember_Role.READER, SpaceMember_Role.REMOVED]);

/** Whether a member with `role` may change a space's objects. */
export const roleCanWrite = (role: SpaceMember_Role | undefined): boolean =>
  role === undefined || !READ_ONLY_ROLES.has(role);

/** Whether this app may write what it reads from GitHub to the space: not in a read-only host, nor as a reader. */
export const canWriteSpace = ({ client, readOnly }: WriteContext, spaceId: SpaceId): boolean => {
  if (readOnly) {
    return false;
  }
  const self = toPublicKey(client?.halo.identity.get()?.identityKey);
  const member = client?.spaces
    .get(spaceId)
    ?.members.get()
    .find((member) => self && toPublicKey(member.identity?.identityKey)?.equals(self));
  return roleCanWrite(member?.role);
};

/** What decides whether the app may write. */
export type WriteContext = {
  client?: Client;
  /** Whether the host is read-only as a whole. */
  readOnly: boolean;
};

/** The {@link WriteContext} of a running app, for work outside React. */
export const writeContext = (manager: CapabilityManager.CapabilityManager): WriteContext => ({
  client: manager.getAll(ClientCapabilities.Client)[0],
  readOnly: ReadOnly.isActive(manager),
});
