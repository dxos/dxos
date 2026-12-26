//
// Copyright 2026 DXOS.org
//

import { type CleanupFn } from '@dxos/async';
import { type ClientServicesProvider } from '@dxos/client-protocol';
import { log } from '@dxos/log';
import { type EdgeStatus } from '@dxos/protocols/buf/dxos/client/services_pb';

/**
 * Calls `onStatus` with each EDGE connection status, resubscribing when the services reconnect: the stream
 * ends with the worker that served it, which would otherwise freeze the last status it reported.
 * `undefined` means there is no status to report.
 */
export const subscribeEdgeStatus = (
  provider: Pick<ClientServicesProvider, 'services' | 'reconnected'>,
  onStatus: (status: EdgeStatus | undefined) => void,
): CleanupFn => {
  const subscribe = () => {
    const stream = provider.services.EdgeAgentService?.queryEdgeStatus();
    stream?.subscribe(
      ({ status }) => onStatus(status),
      (error) => error && log.catch(error),
    );
    return stream;
  };

  let stream = subscribe();
  const unsubscribe = provider.reconnected?.on(() => {
    void stream?.close();
    stream = subscribe();
  });
  return () => {
    unsubscribe?.();
    void stream?.close();
  };
};
