//
// Copyright 2026 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import * as Effect from 'effect/Effect';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect, createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, onTestFinished, test, vi } from 'vitest';
import { WebSocket as NodeWebSocket, WebSocketServer } from 'ws';

import { Config, createClientServices } from '@dxos/client';
import { type ClientServicesRpc, makeDeferredClientServicesRpc } from '@dxos/client-protocol';
import * as EffectEx from '@dxos/effect/EffectEx';
import { SpaceId } from '@dxos/keys';
import { ConfigSchema } from '@dxos/protocols/buf/dxos/config_pb';

import { type HostAddress, parseHostAddress } from './address.ts';
import { type RegisterDevServerHostOptions, registerDevServerHost } from './app/dev-server.ts';
import { registerTauriHost } from './app/tauri.ts';
import { invokeHostOperation } from './operation-rpc.ts';
import { HOST_PATH } from './protocol.ts';
import { HostRelay, type HostRelayOptions } from './vite-plugin/relay.ts';

/** Services that answer `getConfig` with a name, and leave every other call unanswered. */
const makeServices = (name: string): { rpc: ClientServicesRpc } => ({
  rpc: Object.assign(makeDeferredClientServicesRpc(Effect.never), {
    'SystemService.getConfig': () => Effect.succeed(create(ConfigSchema, { runtime: { app: { env: { name } } } })),
  }),
});

const openServices = async ({ url }: HostAddress) => {
  const services = await createClientServices(new Config({ runtime: { client: { remoteSource: url } } }));
  onTestFinished(async () => {
    await services.close();
  });
  await services.open();
  return services;
};

const getName = async (address: HostAddress) => {
  const services = await openServices(address);
  const config = await services.services.SystemService?.getConfig();
  await services.close();
  return config?.runtime?.app?.env?.name;
};

const startRelay = async (options?: HostRelayOptions) => {
  const server = createServer();
  const relay = new HostRelay(options);
  server.on('upgrade', relay.handleUpgrade);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (typeof address !== 'object' || !address) {
    throw new Error('No address.');
  }
  onTestFinished(() => {
    relay.close();
    server.close();
  });
  return `http://127.0.0.1:${address.port}`;
};

/** Node's WebSocket sends no origin, which every browser does. */
const stubBrowserWebSocket = (origin: string) => {
  vi.stubGlobal(
    'WebSocket',
    class extends NodeWebSocket {
      constructor(url: string) {
        super(url, { origin });
      }
    },
  );
};

const openApp = (origin: string, name: string) => {
  const dispose = registerDevServerHost({ services: makeServices(name), origin });
  onTestFinished(dispose);
  return dispose;
};

const upgradeStatus = (url: string, headers: Record<string, string>) =>
  new Promise<number | 'open'>((resolve, reject) => {
    const socket = new NodeWebSocket(url, { headers });
    socket.on('open', () => {
      socket.close();
      resolve('open');
    });
    socket.on('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
    socket.on('error', reject);
  });

describe('dev server bridge', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('reaches the services of the most recently opened app', async ({ expect }) => {
    const origin = await startRelay();
    stubBrowserWebSocket(origin);
    const address = parseHostAddress(origin);

    openApp(origin, 'first');
    await expect.poll(() => getName(address).catch(() => undefined)).toBe('first');

    const closeSecond = openApp(origin, 'second');
    await expect.poll(() => getName(address)).toBe('second');

    closeSecond();
    await expect.poll(() => getName(address)).toBe('first');
  });

  test('serves several connections at once', async ({ expect }) => {
    const origin = await startRelay();
    stubBrowserWebSocket(origin);
    openApp(origin, 'app');
    const address = parseHostAddress(origin);
    await expect.poll(() => getName(address).catch(() => undefined)).toBe('app');
    expect(await Promise.all([getName(address), getName(address), getName(address)])).toEqual(['app', 'app', 'app']);
  });

  test('ends the connection when the app goes away', async ({ expect }) => {
    const origin = await startRelay();
    stubBrowserWebSocket(origin);
    const dispose = openApp(origin, 'app');
    const address = parseHostAddress(origin);
    await expect.poll(() => getName(address).catch(() => undefined)).toBe('app');

    const services = await openServices(address);
    const closed = services.closed?.waitForCount(1);
    dispose();
    expect(await closed).toBeInstanceOf(Error);
  });

  describe('operations', () => {
    const openOperations = async (services: Partial<RegisterDevServerHostOptions['services']>) => {
      const origin = await startRelay();
      stubBrowserWebSocket(origin);
      const dispose = registerDevServerHost({ services: { ...makeServices('app'), ...services }, origin });
      onTestFinished(dispose);
      const address = parseHostAddress(origin);
      await vi.waitUntil(() => getName(address).catch(() => undefined));
      return { address, dispose };
    };

    test('run in the app, which returns their output', async ({ expect }) => {
      const { address } = await openOperations({
        invokeOperation: async (key, input, options) => ({ key, input, options }),
      });
      const request = { key: 'org.example.echo', input: { text: 'hello' }, spaceId: SpaceId.random() };
      expect(await EffectEx.runPromise(invokeHostOperation(address, request))).toEqual({
        key: request.key,
        input: request.input,
        options: { spaceId: request.spaceId },
      });
    });

    test('report why they failed', async ({ expect }) => {
      const { address } = await openOperations({ invokeOperation: () => Promise.reject(new Error('No such chat.')) });
      await expect(EffectEx.runPromise(invokeHostOperation(address, { key: 'x', input: {} }))).rejects.toThrow(
        'No such chat.',
      );
    });

    test('end when the app goes away', async ({ expect }) => {
      const { promise: started, resolve: onStarted } = Promise.withResolvers<void>();
      const { address, dispose } = await openOperations({
        invokeOperation: () => {
          onStarted();
          return new Promise(() => {});
        },
      });
      const running = expect(
        EffectEx.runPromise(invokeHostOperation(address, { key: 'x', input: {} })),
      ).rejects.toThrow();
      await started;
      dispose();
      await running;
    });
  });

  test('says so when no app is open', async ({ expect }) => {
    const origin = await startRelay();
    await expect(getName(parseHostAddress(origin))).rejects.toThrow(/Composer is not open/);
  });

  test('says so when the app does not dial back', async ({ expect }) => {
    const origin = await startRelay({ acceptTimeout: 100 });
    const app = new NodeWebSocket(`${origin.replace('http', 'ws')}${HOST_PATH}?role=app`, { origin });
    await new Promise((resolve) => app.on('open', resolve));
    await expect(getName(parseHostAddress(origin))).rejects.toThrow(/did not answer/);
  });

  test('says so when nothing listens', async ({ expect }) => {
    await expect(getName(parseHostAddress('localhost:1'))).rejects.toThrow(/No connection/);
  });

  test('closing while connecting ends the attempt', async ({ expect }) => {
    // Accepts connections, and never answers the handshake.
    const { promise: dropped, resolve: onDropped } = Promise.withResolvers<void>();
    const { promise: dialed, resolve: onDialed } = Promise.withResolvers<void>();
    const server = createTcpServer((socket) => {
      socket.on('close', () => onDropped()).on('error', () => {});
      socket.once('data', () => onDialed());
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => {
      server.close();
    });
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    const services = await createClientServices(
      new Config({ runtime: { client: { remoteSource: `ws://127.0.0.1:${port}` } } }),
    );
    const opening = expect(services.open()).rejects.toThrow(/No connection/);
    await dialed;
    await services.close();
    await opening;
    await dropped;
  });

  test('sends a token to another machine only over TLS', async ({ expect }) => {
    const create = (remoteSource: string) =>
      createClientServices(
        new Config({ runtime: { client: { remoteSource, remoteSourceAuthenticationToken: 'secret' } } }),
      );
    await expect(create('ws://services.example')).rejects.toThrow(/wss/);
    await expect(create('wss://services.example')).resolves.toBeDefined();
    await expect(create('ws://localhost:1')).resolves.toBeDefined();
  });

  test('survives a request target that does not parse', async ({ expect }) => {
    const origin = await startRelay();
    const socket = connect(Number(new URL(origin).port), '127.0.0.1');
    socket.on('error', () => {});
    socket.write('GET //[ HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    onTestFinished(() => {
      socket.destroy();
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect(getName(parseHostAddress(origin))).rejects.toThrow(/Composer is not open/);
  });

  test('admits only the app itself and local processes', async ({ expect }) => {
    const origin = await startRelay();
    const url = `${origin.replace('http', 'ws')}${HOST_PATH}`;
    expect(await upgradeStatus(`${url}?role=app`, { origin })).toBe('open');
    expect(await upgradeStatus(`${url}?role=app`, { origin: 'https://evil.example' })).toBe(403);
    expect(await upgradeStatus(`${url}?role=app`, { origin: 'http://evil.example', host: 'evil.example' })).toBe(403);
    expect(await upgradeStatus(`${url}?role=app`, {})).toBe(403);
    expect(await upgradeStatus(`${url}?role=cli`, {})).toBe('open');
    expect(await upgradeStatus(`${url}?role=cli`, { origin })).toBe(403);
    expect(await upgradeStatus(`${url}?role=cli`, { 'x-forwarded-for': '203.0.113.1' })).toBe(403);
    expect(await upgradeStatus(url, {})).toBe(403);
  });
});

/** Stands in for `dx_host.rs`: the same commands over the same kind of socket. */
const startShell = async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dx-host-'));
  const path = join(dir, 'composer.sock');
  const sockets = new Map<number, NodeWebSocket>();
  let onConnection: ((id: number) => void) | undefined;
  const server = createServer();
  new WebSocketServer({ server }).on('connection', (socket) => {
    socket.binaryType = 'arraybuffer';
    socket.pause();
    const id = sockets.size;
    sockets.set(id, socket);
    onConnection?.(id);
  });
  await new Promise<void>((resolve) => server.listen(path, resolve));
  onTestFinished(() => {
    sockets.forEach((socket) => socket.terminate());
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  class Channel<T> {
    constructor(readonly onmessage: (message: T) => void) {}
  }

  const invoke = async (command: string, args?: any, options?: { headers: Record<string, string> }) => {
    switch (command) {
      case 'dx_host_listen':
        onConnection = args.onConnection.onmessage;
        return;
      case 'dx_host_accept': {
        const socket = sockets.get(args.id);
        socket?.on('message', (data) => args.onMessage.onmessage(data));
        socket?.on('close', () => args.onMessage.onmessage(new ArrayBuffer(0)));
        socket?.resume();
        return;
      }
      case 'dx_host_send':
        sockets.get(Number(options?.headers['dx-host-connection']))?.send(args);
        return;
      case 'dx_host_close':
        sockets.get(args.id)?.close();
        return;
    }
    throw new Error(`Unknown command: ${command}`);
  };

  return { path, core: { invoke, Channel } };
};

describe('desktop bridge', () => {
  test('reaches the services of the app', async ({ expect }) => {
    const { path, core } = await startShell();
    await registerTauriHost({ services: makeServices('desktop'), core });
    const address = parseHostAddress(`unix://${path}`);
    expect(await Promise.all([getName(address), getName(address)])).toEqual(['desktop', 'desktop']);
  });

  test('says so when the app is not running', async ({ expect }) => {
    await expect(getName(parseHostAddress('unix:///nonexistent/composer.sock'))).rejects.toThrow(/No connection/);
  });
});
