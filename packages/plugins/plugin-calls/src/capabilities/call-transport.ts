//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { EdgeServiceName, getEdgeServiceEndpoint } from '@dxos/config';
import { log } from '@dxos/log';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { CallsCapabilities } from '#types';

import { CallsNamespace } from '../namespace.ts';

const CLOUDFLARE_TRANSPORT_KIND = 'org.dxos.call.transport.cloudflare';

/** Built-in Cloudflare {@link CallsCapabilities.CallTransportProvider} over `CallManager`. */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    // Presence of a transport provider is what the UI offers a call on, so an unconfigured calls
    // service must contribute nothing rather than let `join()` fail behind an enabled control.
    const client = yield* ClientCapabilities.Client;
    if (!getEdgeServiceEndpoint(client.config, EdgeServiceName.Calls)) {
      log('cloudflare call transport disabled: calls service is not configured');
      return [];
    }

    // Resolve the manager lazily in callbacks so this module does not force the
    // manager's activation ordering.
    const capabilities = yield* Capability.Service;

    return Capability.contribute(CallsCapabilities.CallTransportProvider, {
      kind: CLOUDFLARE_TRANSPORT_KIND,
      label: 'Cloudflare',
      join: async (roomId) => {
        const callManager = capabilities.get(CallsCapabilities.Manager);
        // Joining is exclusive — a second join is ignored (and `setRoomId` is ignored while joined),
        // so leave any in-progress call before switching rooms.
        if (callManager.joined) {
          await callManager.leave();
        }
        callManager.setRoomId(roomId);
        try {
          await callManager.join();
        } catch (error) {
          // Shown here, so that no control that starts a call can fail in silence.
          await capabilities.get(Capabilities.OperationInvoker).invokePromise(LayoutOperation.AddToast, {
            id: `${CallsNamespace.key}.join-failed`,
            icon: 'ph--warning--regular',
            title: ['join-failed.title', { ns: CallsNamespace.key }],
            description: error instanceof Error ? error.message : String(error),
          });
          throw error;
        }
      },
      leave: async () => {
        const callManager = capabilities.get(CallsCapabilities.Manager);
        await callManager.leave();
      },
    });
  }),
);
