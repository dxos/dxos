//
// Copyright 2024 DXOS.org
//

import { log } from '@dxos/log';
import { type Runtime_Services_IceProvider } from '@dxos/protocols/buf/dxos/config_pb';

/** Below the transport's connection timeout, so that a provider that hangs leaves time to connect without a relay. */
const REQUEST_TIMEOUT = 5_000;

export interface IceProvider {
  getIceServers: () => Promise<RTCIceServer[]>;
}

export type IceProviderOptions = {
  /** Milliseconds to wait for a provider's answer. */
  timeout?: number;
};

/**
 * Asks each provider for its ICE servers and keeps the answer. A provider that fails is asked again for the next
 * connection, since some peers can connect only through a relay.
 */
export const createIceProvider = (
  iceProviders: Runtime_Services_IceProvider[],
  { timeout = REQUEST_TIMEOUT }: IceProviderOptions = {},
): IceProvider => {
  const cachedIceServers = new Map<string, RTCIceServer[]>();

  const getProviderServers = async (urls: string): Promise<RTCIceServer[]> => {
    const cached = cachedIceServers.get(urls);
    if (cached) {
      return cached;
    }

    try {
      // Aborted rather than abandoned: Chromium holds every later request to a URL behind one that is still open.
      const response = await fetch(urls, { method: 'GET', signal: AbortSignal.timeout(timeout) });
      if (!response.ok) {
        throw new Error(`ICE provider answered ${response.status}`);
      }
      const { iceServers }: { iceServers: RTCIceServer[] } = await response.json();
      cachedIceServers.set(urls, iceServers);
      return iceServers;
    } catch (err) {
      const isDev = typeof window !== 'undefined' && window.location.href.includes('localhost');
      if (!isDev) {
        log.error('Failed to fetch ICE servers from provider', { urls, err });
      }
      return [];
    }
  };

  return {
    getIceServers: async () => (await Promise.all(iceProviders.map(({ urls }) => getProviderServers(urls)))).flat(),
  };
};
