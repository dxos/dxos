//
// Copyright 2026 DXOS.org
//

import * as Role from '@dxos/app-framework/Role';

/**
 * Surface role token for rows on the Account page of an identity that has no account, under the request form.
 * Contributors render `Form.Field`s, each a way to get an account.
 */
export const AccountMissing: Role.Role<Record<string, unknown>> = Role.make(
  'org.dxos.plugin.client.role.accountMissing',
);
