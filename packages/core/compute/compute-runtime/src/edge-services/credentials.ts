//
// Copyright 2026 DXOS.org
//

import * as Credential from '@dxos/compute/Credential';
import * as Service from '@dxos/compute/Service';
import { Database } from '@dxos/echo';

import { credentialsLayerFromDatabase } from '../services/index.ts';

/** The space's stored credentials, resolving managed tokens through `AccessTokenResolver`. */
export const credentials = Service.provide(Credential.CredentialsService, {
  lifecycle: 'application',
  requires: [Database.Service, Credential.AccessTokenResolver],
  make: () => credentialsLayerFromDatabase({ caching: true }),
});
