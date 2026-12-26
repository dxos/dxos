//
// Copyright 2024 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import fetchMock from 'fetch-mock';
import { createServer } from 'node:http';
import { afterEach, describe, expect, test } from 'vitest';

import { invariant } from '@dxos/invariant';
import { Runtime_Services_IceProviderSchema } from '@dxos/protocols/buf/dxos/config_pb';

import { createIceProvider } from './ice.ts';

describe('Ice', () => {
  const providerUrl = 'http://localhost:8787/ice';
  const providedIceServers: RTCIceServer[] = [
    {
      urls: ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478?transport=udp'],
      username: 'test-user',
      credential: 'test-cred',
    },
  ];

  afterEach(() => {
    fetchMock.restore();
  });

  test('ice provider results are correctly merged', async () => {
    // set-up mock

    fetchMock.getOnce(providerUrl, { iceServers: providedIceServers });

    const iceServers = await createIceProvider([
      create(Runtime_Services_IceProviderSchema, { urls: providerUrl }),
    ]).getIceServers();
    expect(iceServers).to.deep.eq(providedIceServers);
  });

  test('ice provider errors are handled', async () => {
    // mock error
    fetchMock.getOnce(providerUrl, 500);

    const iceServers = await createIceProvider([
      create(Runtime_Services_IceProviderSchema, { urls: providerUrl }),
    ]).getIceServers();
    expect(iceServers).to.deep.eq([]);
  });

  test('a failed request is made again for the next connection, and an answer is kept', async () => {
    fetchMock.getOnce(providerUrl, { status: 500, body: { error: 'unavailable' } });
    const provider = createIceProvider([create(Runtime_Services_IceProviderSchema, { urls: providerUrl })]);
    expect(await provider.getIceServers()).to.deep.eq([]);

    fetchMock.getOnce(providerUrl, { iceServers: providedIceServers }, { overwriteRoutes: true });
    expect(await provider.getIceServers()).to.deep.eq(providedIceServers);
    expect(await provider.getIceServers()).to.deep.eq(providedIceServers);
    expect(fetchMock.calls(providerUrl)).toHaveLength(2);
  });

  test('a request that hangs is aborted, and the next connection asks again', async ({ onTestFinished }) => {
    let requests = 0;
    const aborted = Promise.withResolvers<void>();
    const server = createServer((request, response) => {
      requests += 1;
      if (requests === 1) {
        request.socket.once('close', () => aborted.resolve());
        return;
      }
      response.setHeader('content-type', 'application/json').end(JSON.stringify({ iceServers: providedIceServers }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => {
      server.closeAllConnections();
      server.close();
    });

    const address = server.address();
    invariant(address && typeof address === 'object');
    const urls = `http://127.0.0.1:${address.port}/ice`;
    const provider = createIceProvider([create(Runtime_Services_IceProviderSchema, { urls })], { timeout: 50 });
    expect(await provider.getIceServers()).to.deep.eq([]);
    // Chromium holds later requests to a URL behind one that is still open.
    await aborted.promise;
    expect(await provider.getIceServers()).to.deep.eq(providedIceServers);
  });
});
