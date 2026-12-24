//
// Copyright 2026 DXOS.org
//

import { useContext, useMemo } from 'react';

import { CallsServiceClient } from '@dxos/client/calls';
import { EdgeServiceName, getEdgeServiceEndpoint } from '@dxos/config';
import { Context } from '@dxos/context';
import { invariant } from '@dxos/invariant';

import { ClientContext } from './context.ts';

/**
 * Mints a participant token for this identity's one-person RealtimeKit transcription meeting. A recent token is
 * answered again, without the requests that mint one, unless asked to `refresh`.
 */
export type JoinTranscription = (options?: { refresh?: boolean }) => Promise<{ authToken: string }>;

/** How long a token is reused; calls-service issues them for 6 hours, and a session may outlast its start. */
const TOKEN_REUSE_MS = 60 * 60 * 1_000;

/**
 * Hook returning the authenticated join for live transcription (`CallsServiceClient.joinTranscription`), or `undefined` when
 * EDGE is not configured — so a transcription control can stay disabled instead of failing once pressed.
 *
 * Returns `undefined` outside a `ClientProvider` rather than throwing, for the same reason as
 * {@link useEdgeServiceEndpoint}: its callers are app-wide drivers that render before the client arrives.
 */
export const useJoinTranscription = (): JoinTranscription | undefined => {
  const client = useContext(ClientContext)?.client;
  const configured = client ? getEdgeServiceEndpoint(client.config, EdgeServiceName.Calls) !== undefined : false;
  return useMemo(() => {
    if (!client || !configured) {
      return undefined;
    }

    let last: { identityDid: string; at: number; joined: ReturnType<JoinTranscription> } | undefined;
    return ({ refresh = false } = {}) => {
      const identityDid = client.halo.identity.get()?.did;
      invariant(identityDid, 'Transcription needs an identity.');
      if (!refresh && last?.identityDid === identityDid && Date.now() - last.at < TOKEN_REUSE_MS) {
        return last.joined;
      }
      const joined = new CallsServiceClient(client.edge.http).joinTranscription(Context.default(), identityDid);
      const current = { identityDid, at: Date.now(), joined };
      last = current;
      joined.catch(() => {
        // A failed join is not worth repeating.
        if (last === current) {
          last = undefined;
        }
      });
      return joined;
    };
  }, [client, configured]);
};
