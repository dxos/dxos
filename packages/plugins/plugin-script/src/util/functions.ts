//
// Copyright 2025 DXOS.org
//

import { getInvocationUrl } from '@dxos/compute-runtime';
import { Entity } from '@dxos/echo';
import { type PublicKey } from '@dxos/keys';
import { bufWkt, createBuf, fromDate, fromPublicKey } from '@dxos/protocols/buf';
import {
  ClaimSchema,
  type Credential,
  CredentialSchema,
  ServiceAccessSchema,
} from '@dxos/protocols/buf/dxos/halo/credentials_pb';

import { Script } from '#types';

/** The URL that invokes the script's deployed function; absent until it is deployed. */
export const getFunctionUrl = ({ script, edgeUrl }: { script: Script.Script; edgeUrl: string }): string | undefined => {
  const functionId = Script.getFunctionId(script);
  return functionId
    ? getInvocationUrl(functionId, edgeUrl, { spaceId: Entity.getDatabase(script)?.spaceId })
    : undefined;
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
