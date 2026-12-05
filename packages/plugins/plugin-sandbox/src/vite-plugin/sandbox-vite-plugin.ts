//
// Copyright 2026 DXOS.org
//

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createInterface } from 'node:readline';
import type { Connect, Plugin } from 'vite';

import { log } from '@dxos/log';

import { DEV_HOST_PATH, type Endpoint } from '../services/dev-host.ts';

// Raw promises: this is the node platform boundary inside a dev-server request handler.

export type SandboxVitePluginOptions = {
  /** Route to answer on; defaults to {@link DEV_HOST_PATH}. */
  path?: string;
};

/** How long the helper may take to report its port. */
const START_TIMEOUT_MS = 15_000;

/** How long the helper may take to stop once its input ends. */
const CLOSE_TIMEOUT_MS = 5_000;

/** The desktop app's `dx-sandbox` helper, run by Node from this package's build. */
const HELPER_PROGRAM = `
const { runSidecar } = await import(process.env.DX_SANDBOX_HELPER_MODULE);
await runSidecar({ input: process.stdin, output: process.stdout, env: process.env });
process.exit(0);
`;

/**
 * Runs local sandboxes for a page a vite dev server serves: the dev server starts the desktop app's sandbox helper
 * (`runSidecar` over `LocalSandboxBackend`) and answers the page with where it listens, and the page reaches it as the
 * desktop app's webview reaches `dx-sandbox`.
 *
 * The helper runs in a process of its own, started while the dev server is young: a dev server watching the monorepo
 * holds more descriptors than `posix_spawn` accepts on macOS, so nothing it spawns later starts.
 *
 * The answer carries the helper's token, which runs commands as the developer, so the route admits only the page the
 * developer opened: a loopback peer, a JSON request, and a same-origin `Origin`.
 */
export const SandboxVitePlugin = ({ path = DEV_HOST_PATH }: SandboxVitePluginOptions = {}): Plugin => {
  let child: ChildProcessWithoutNullStreams | undefined;
  let running: Promise<Endpoint> | undefined;

  const start = (): Promise<Endpoint> =>
    new Promise<Endpoint>((resolve, reject) => {
      const token = randomBytes(32).toString('hex');
      let helper: ChildProcessWithoutNullStreams;
      try {
        helper = spawn(process.execPath, ['--input-type=module', '-e', HELPER_PROGRAM], {
          env: { ...process.env, DX_SANDBOX_HELPER_MODULE: import.meta.resolve('@dxos/plugin-sandbox/vite-plugin') },
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (error) {
        reject(new Error(`the dev server can no longer start processes (${String(error)}); restart it`));
        return;
      }
      child = helper;
      // A helper that never became usable is stopped, or each retry would leave another one running.
      const abandon = (reason: string) => {
        helper.kill();
        reject(new Error(reason));
      };
      const timer = setTimeout(() => abandon('the sandbox helper did not report a port in time'), START_TIMEOUT_MS);
      createInterface({ input: helper.stdout }).once('line', (line) => {
        clearTimeout(timer);
        try {
          const { port } = JSON.parse(line);
          log.info('sandbox host running', { pid: helper.pid, port });
          resolve({ port, token });
        } catch (error) {
          abandon(`unexpected first line from the sandbox helper: ${line} (${String(error)})`);
        }
      });
      helper.stderr.on('data', (chunk) => log.info('sandbox host', { output: String(chunk).trim() }));
      helper.on('error', (error) => reject(error));
      helper.on('exit', (code, signal) => {
        clearTimeout(timer);
        if (child === helper) {
          child = undefined;
          running = undefined;
        }
        reject(new Error(`the sandbox helper exited (code ${code}, signal ${signal})`));
      });
      // The helper reads its token from the first line of input and stops when input ends, so it never outlives this.
      helper.stdin.write(`${token}\n`);
    });

  const endpoint = (): Promise<Endpoint> =>
    (running ??= start().catch((error) => {
      running = undefined;
      throw error;
    }));

  const middleware = async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    if (req.method !== 'POST' || !req.url?.startsWith(path)) {
      return next();
    }
    if (!isLoopback(req.socket.remoteAddress)) {
      return fail(res, 403, 'sandbox host requests are accepted from this machine only');
    }
    if (!req.headers['content-type']?.includes('application/json')) {
      return fail(res, 415, 'content-type must be application/json');
    }
    const origin = req.headers.origin;
    if (origin && hostOf(origin) !== req.headers.host) {
      return fail(res, 403, 'cross-origin request');
    }
    try {
      const { port, token } = await endpoint();
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ port, token }));
    } catch (error) {
      fail(res, 500, `sandbox host failed to start: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  /** Stops the helper: it closes once its input ends. */
  const close = async (): Promise<void> => {
    const helper = child;
    running = undefined;
    child = undefined;
    if (!helper || helper.exitCode !== null || helper.signalCode !== null) {
      return;
    }
    const exited = new Promise<void>((resolve) => helper.once('exit', () => resolve()));
    helper.stdin.end();
    const timer = setTimeout(() => helper.kill(), CLOSE_TIMEOUT_MS);
    await exited;
    clearTimeout(timer);
  };

  const mount = (server: {
    middlewares: Connect.Server;
    httpServer: { on: (event: 'close', listener: () => void) => unknown } | null;
  }) => {
    server.middlewares.use(middleware);
    server.httpServer?.on('close', () => void close());
  };

  return {
    name: 'dx-sandbox-host',
    apply: 'serve',
    configResolved: () => {
      endpoint().catch((error) => log.warn('sandbox host failed to start', { error }));
    },
    configureServer: (server) => mount(server),
    configurePreviewServer: (server) => mount(server),
  };
};

const isLoopback = (address: string | undefined): boolean =>
  address !== undefined && (address === '::1' || /^127\./.test(address) || /^::ffff:127\./.test(address));

/** An opaque origin (`null`, from a sandboxed frame) has no host, so it never matches. */
const hostOf = (origin: string): string | undefined => {
  try {
    return new URL(origin).host;
  } catch {
    return undefined;
  }
};

const fail = (res: ServerResponse, status: number, error: string): void => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error }));
};
