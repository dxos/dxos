//
// Copyright 2026 DXOS.org
//

import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { type AddressInfo } from 'node:net';
import { join, sep } from 'node:path';
import { type Plugin } from 'vite';

/** Where a story asks for the proxy's address. */
const ROUTE = '/api/transcribe';

/** The Workers AI speech models a story may open, each with the options its stream is opened with. */
const MODELS: Record<string, { id: string; params: Record<string, string> }> = {
  'nova-3': { id: '@cf/deepgram/nova-3', params: { interim_results: 'true', punctuate: 'true' } },
  'flux': { id: '@cf/deepgram/flux', params: {} },
};

const AUDIO_PARAMS = { encoding: 'linear16', sample_rate: '16000' };

type Credentials = { accountId: string; token: string };

const readVariable = (text: string, name: string): string | undefined =>
  text
    .match(new RegExp(`^(?:export )?${name}=(.+)$`, 'm'))?.[1]
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2') || undefined;

/** The Workers AI account and token, from the environment, else from the first `.secrets/` file that has both. */
const readCredentials = (rootDir: string): Credentials | undefined => {
  const { CLOUDFLARE_ACCOUNT_ID: accountId, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (accountId && token) {
    return { accountId, token };
  }
  // A harness worktree's `.secrets/` starts empty, so the primary checkout's is read too.
  const primary = rootDir.split(`${sep}.claude${sep}worktrees${sep}`)[0];
  for (const root of new Set([rootDir, primary])) {
    for (const name of ['cloudflare.env', 'ai-gateway.env']) {
      const file = join(root, '.secrets', name);
      if (existsSync(file)) {
        const text = readFileSync(file, 'utf8');
        const accountId = readVariable(text, 'CLOUDFLARE_ACCOUNT_ID');
        const token = readVariable(text, 'CLOUDFLARE_API_TOKEN');
        if (accountId && token) {
          return { accountId, token };
        }
      }
    }
  }
  return undefined;
};

/** Starts the WebSocket proxy on a free loopback port and resolves with its URL, which carries a secret path. */
const startProxy = async (credentials: Credentials): Promise<{ url: string; close: () => void }> => {
  const { WebSocket, WebSocketServer } = await import('ws');
  // A browser lets any page open a loopback WebSocket, so only a page that could read ROUTE same-origin gets in.
  const path = `/${randomUUID()}`;
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0, path });
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  server.on('connection', (client, request) => {
    const model = MODELS[new URL(request.url ?? '', 'http://localhost').searchParams.get('model') ?? ''];
    if (!model) {
      client.close(1008, 'Unknown model');
      return;
    }

    const query = new URLSearchParams({ ...AUDIO_PARAMS, ...model.params });
    const upstream = new WebSocket(
      `wss://api.cloudflare.com/client/v4/accounts/${credentials.accountId}/ai/run/${model.id}?${query}`,
      { headers: { Authorization: `Bearer ${credentials.token}` } },
    );
    upstream.on('open', () => client.send(JSON.stringify({ type: 'Ready' })));
    upstream.on('message', (data, isBinary) => client.send(data, { binary: isBinary }));
    upstream.on('error', (error) => client.close(1011, error.message.slice(0, 100)));
    upstream.on('close', () => client.close(1000));
    client.on('message', (data, isBinary) => {
      if (upstream.readyState === WebSocket.OPEN) {
        upstream.send(data, { binary: isBinary });
      }
    });
    client.on('close', () => upstream.close());
    client.on('error', () => upstream.close());
  });

  const { port } = server.address() as AddressInfo;
  return { url: `ws://127.0.0.1:${port}${path}`, close: () => server.close() };
};

/**
 * Streams a story's audio to a Workers AI speech model, keeping the Cloudflare token out of the browser. The proxy has
 * its own port because Storybook runs Vite in middleware mode, which gives a plugin no HTTP server to upgrade on; it
 * starts on the first request, so a session that never transcribes opens nothing.
 */
export const transcribeProxyPlugin = ({ rootDir }: { rootDir: string }): Plugin => ({
  name: 'dxos:transcribe-proxy',
  apply: 'serve',
  configureServer: (server) => {
    let proxy: ReturnType<typeof startProxy> | undefined;
    server.middlewares.use(ROUTE, async (_request, response) => {
      const reply = (status: number, body: Record<string, string>) => {
        response.statusCode = status;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify(body));
      };
      const credentials = readCredentials(rootDir);
      if (!credentials) {
        reply(503, {
          error: 'Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers AI) in .secrets/cloudflare.env.',
        });
        return;
      }
      try {
        proxy ??= startProxy(credentials);
        reply(200, { url: (await proxy).url });
      } catch (error) {
        proxy = undefined;
        reply(500, { error: String(error) });
      }
    });
    server.watcher.once('close', () => void proxy?.then(({ close }) => close()));
  },
});
