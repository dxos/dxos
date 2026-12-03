//
// Copyright 2025 DXOS.org
//

import { getUserFunctionIdInMetadata } from '@dxos/compute-runtime';
import { getInvocationUrl } from '@dxos/compute-runtime';
import * as Script from '@dxos/compute/Script';
import { Obj } from '@dxos/echo';
import { type PublicKey } from '@dxos/keys';
import { bufWkt, createBuf, fromDate, fromPublicKey } from '@dxos/protocols/buf';
import {
  ClaimSchema,
  type Credential,
  CredentialSchema,
  ServiceAccessSchema,
} from '@dxos/protocols/buf/dxos/halo/credentials_pb';

/**
 * Get the function URL for a given script and client configuration
 */
export const getFunctionUrl = ({
  script,
  fn,
  edgeUrl,
}: {
  script: Script.Script;
  fn: any;
  edgeUrl: string;
}): string | undefined => {
  const spaceId = Obj.getDatabase(script)?.spaceId;
  const existingFunctionId = fn && getUserFunctionIdInMetadata(Obj.getMeta(fn));

  if (!existingFunctionId) {
    return undefined;
  }

  return getInvocationUrl(existingFunctionId, edgeUrl, {
    spaceId,
  });
};

export const getAccessCredential = (identityKey: PublicKey): Credential => {
  const key = fromPublicKey(identityKey);
  return createBuf(CredentialSchema, {
    issuer: key,
    issuanceDate: fromDate(new Date()),
    subject: createBuf(ClaimSchema, {
      id: key,
      assertion: bufWkt.anyPack(
        ServiceAccessSchema,
        createBuf(ServiceAccessSchema, {
          serverName: 'hub.dxos.network',
          serverKey: key,
          identityKey: key,
          capabilities: ['composer:beta'],
        }),
      ),
    }),
  });
};
