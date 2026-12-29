//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';
import { WebSocketServer } from 'ws';

import { Config } from '@dxos/client';
import { makeDeferredClientServicesRpc } from '@dxos/client-protocol';
import { serveConnection } from '@dxos/host-bridge';
import { EntityId, SpaceId } from '@dxos/keys';
import { createBuf } from '@dxos/protocols/buf';
import { type Config as ConfigProto, ConfigSchema } from '@dxos/protocols/buf/dxos/config_pb';
import { createWebSocketConnection } from '@dxos/websocket-rpc';

import { needsHost, withHostEnvironment, withRemoteSource } from './host.ts';
import { runDx, runDxAsync } from './testing/index.ts';

const HOST_CONFIG: ConfigProto = createBuf(ConfigSchema, {
  runtime: {
    app: { env: { DX_HUB_URL: 'https://app.example/hub' } },
    services: { edge: { url: 'https://app.example/edge' } },
  },
});

describe('needsHost', () => {
  test('only for an invocation that runs a command', ({ expect }) => {
    expect(needsHost(['space', 'list'])).toBe(true);
    expect(needsHost([])).toBe(false);
    expect(needsHost(['--version'])).toBe(false);
    expect(needsHost(['space', '--help'])).toBe(false);
  });
});

describe('withRemoteSource', () => {
  test('does not pass the token for other services on to the app', ({ expect }) => {
    const local = new Config({
      runtime: {
        client: {
          remoteSource: 'wss://services.example',
          remoteSourceAuthenticationToken: 'secret',
          storage: { dataRoot: '/local' },
        },
      },
    });
    const { runtime } = withRemoteSource(local, { url: 'ws://localhost:5173', label: 'app' }).values;
    expect(runtime?.client?.remoteSource).toBe('ws://localhost:5173');
    expect(runtime?.client?.remoteSourceAuthenticationToken).toBeFalsy();
    expect(runtime?.client?.storage?.dataRoot).toBe('/local');
  });
});

describe('withHostEnvironment', () => {
  test('replaces the network services of the CLI, and keeps the rest of its config', ({ expect }) => {
    const local = new Config({
      runtime: {
        client: { storage: { dataRoot: '/local' } },
        services: { edge: { url: 'https://cli.example/edge' }, ai: { server: 'https://cli.example/ai' } },
      },
    });
    const { runtime } = withHostEnvironment(local, new Config(HOST_CONFIG)).values;
    expect(runtime?.services?.edge?.url).toBe('https://app.example/edge');
    expect(runtime?.services?.ai).toBeUndefined();
    expect(runtime?.app?.env?.DX_HUB_URL).toBe('https://app.example/hub');
    expect(runtime?.client?.storage?.dataRoot).toBe('/local');
  });

  test('a hub set for the CLI wins', ({ expect }) => {
    const local = new Config({ runtime: { app: { env: { DX_HUB_URL: 'https://cli.example/hub' } } } });
    const { runtime } = withHostEnvironment(local, new Config(HOST_CONFIG)).values;
    expect(runtime?.app?.env?.DX_HUB_URL).toBe('https://cli.example/hub');
  });
});

/** Runs `dx` against a stand-in for the desktop app, listening where the app does. */
describe('dx with DX_HOST', () => {
  let home: string;
  let close: () => void;
  /** Cuts the connection the command holds, as a page that reloads does; the one its operation runs over stays. */
  let loseHost: () => void;

  beforeAll(async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-test-'));
    const socket = path.join(home, '.local/state/dx/run/composer.sock');
    fs.mkdirSync(path.dirname(socket), { recursive: true });

    // Every service but the one that opening a host needs stays unanswered.
    const rpc = Object.assign(makeDeferredClientServicesRpc(Effect.never), {
      'SystemService.getConfig': () => Effect.succeed(HOST_CONFIG),
    });
    const server = createServer();
    const webSocketServer = new WebSocketServer({ server });
    webSocketServer.on('connection', (webSocket) => {
      void serveConnection(createWebSocketConnection(webSocket), {
        rpc,
        invokeOperation: () => {
          loseHost();
          return new Promise(() => {});
        },
      });
    });
    loseHost = () => [...webSocketServer.clients][0]?.terminate();
    await new Promise<void>((resolve) => server.listen(socket, resolve));
    close = () => {
      webSocketServer.clients.forEach((client) => client.terminate());
      server.close();
      fs.rmSync(home, { recursive: true, force: true });
    };
  });

  afterAll(() => close?.());

  const dx = (args: string[]) => runDxAsync(args, { home, env: { DX_HOST: 'composer' } });

  test('takes the environment of the app', async ({ expect }) => {
    const { stdout, status } = await dx(['config', 'view', '--json']);
    expect(status).toBe(0);
    expect(stdout).toContain('https://app.example/edge');
  });

  test('says that a prompt may have been sent when the app goes away while it is answered', async ({ expect }) => {
    const { stdout, stderr, status } = await dx([
      ...['session', 'prompt', EntityId.random(), 'Do it.'],
      ...['--space-id', SpaceId.random()],
    ]);
    expect(status).toBe(1);
    expect(stdout + stderr).toContain('Lost the connection to Composer at composer');
    expect(stdout + stderr).toContain('check before you run it again');
  });

  test.for([
    ['reset', '--hard'],
    ['profile', 'reset', '--force'],
  ])('does not delete local files: %s %s', async (args, { expect }) => {
    const sentinel = path.join(home, '.local/share/dx/sentinel.txt');
    fs.mkdirSync(path.dirname(sentinel), { recursive: true });
    fs.writeFileSync(sentinel, 'sentinel');

    const { stderr, stdout, status } = await dx(args);
    expect(status).toBe(1);
    expect(stdout + stderr).toContain('DX_HOST');
    expect(fs.existsSync(sentinel)).toBe(true);
  });

  test('says how to fix a host it cannot use', ({ expect }) => {
    const unavailable = runDx(['space', 'list'], { home, env: { DX_HOST: 'composer-staging' } });
    expect(unavailable.status).toBe(1);
    expect(unavailable.stdout + unavailable.stderr).toContain('Cannot use Composer at composer-staging');

    const invalid = runDx(['space', 'list'], { home, env: { DX_HOST: 'true' } });
    expect(invalid.status).toBe(1);
    expect(invalid.stdout + invalid.stderr).toContain('Use the URL of a Composer dev server');
  });
});
