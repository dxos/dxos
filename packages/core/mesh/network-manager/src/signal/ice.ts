//
// Copyright 2024 DXOS.org
//

import { asyncTimeout } from '@dxos/async';
import { log } from '@dxos/log';
import { type Runtime_Services_IceProvider } from '@dxos/protocols/buf/dxos/config_pb';

export interface IceProvider {
  getIceServers: () => Promise<RTCIceServer[]>;
}

/**
 * Asks each provider for its ICE servers and keeps the answer. A provider that fails is asked again for the next
 * connection, since some peers can connect only through a relay.
 */
export const createIceProvider = (iceProviders: Runtime_Services_IceProvider[]): IceProvider => {
  const cachedIceServers = new Map<string, RTCIceServer[]>();

  const getProviderServers = async (urls: string): Promise<RTCIceServer[]> => {
    const cached = cachedIceServers.get(urls);
    if (cached) {
      return cached;
    }

    try {
      const response = await asyncTimeout(fetch(urls, { method: 'GET' }), 10_000);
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
