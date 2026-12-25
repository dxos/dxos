#!/usr/bin/env node
//
// Copyright 2026 DXOS.org
//

// Shares a local dev server through a hostc tunnel, behind a guard that requires a key and
// refuses the dev server's shell, agent and file routes. See ../SKILL.md.

import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs, stripVTControlCharacters } from 'node:util';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const HOSTC = path.join(REPO_ROOT, 'node_modules/hostc/dist/hostc.mjs');
// Storybook pins hot reload to its local port, which the public host does not serve.
const HMR_PORT = /const hmrPort = \d+;/;
const KEY_PARAM = 'tunnel-key';
const COOKIE = 'dx_tunnel_key';

/** All hostc is given: it is third-party code, and the environment holds credentials. */
const HOSTC_ENV = ['PATH', 'HOME', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'HOSTC_SERVER'];

/** Dev-server routes that run code, or read and write files, on this machine. */
const BLOCKED_ROUTES = ['/api', '/__dx', '/__open-in-editor', '/__inspect'];

/** Where `@dxos/vite-plugin-log` receives browser logs; it only appends to the dev server's `app.log`. */
const LOG_SINK = '/@dxos-plugin-log/sink';

const RETRY_WORKER = '/@dx-tunnel/retry.js';

/**
 * Fetches scripts and styles again when they are cut off. Browsers never retry a failed module import, so one lost
 * file among the thousands an unbundled page loads would stop the app.
 */
const RETRY_WORKER_SOURCE = `
const RETRIED = ['script', 'style', 'worker', 'sharedworker'];
const DELAYS = [100, 300, 1000, 3000];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !RETRIED.includes(request.destination) || new URL(request.url).origin !== location.origin) {
    return;
  }
  event.respondWith((async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetch(request, attempt > 0 ? { cache: 'reload' } : undefined);
        // Read whole, because a file can be cut off after its headers arrive.
        const body = await response.arrayBuffer();
        const { status, statusText, headers } = response;
        return new Response([204, 304].includes(status) ? null : body, { status, statusText, headers });
      } catch (error) {
        if (attempt === DELAYS.length) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, DELAYS[attempt]));
      }
    }
  })());
});
`;

/** Opens `location` once the retry worker controls the page, or without it where service workers are unavailable. */
const openPage = (location) => `<!doctype html>
<meta charset="utf-8">
<title>Opening the dev server</title>
<script type="module">
  const open = () => window.location.replace(${JSON.stringify(location).replace(/</g, '\\u003c')});
  setTimeout(open, 5000);
  try {
    const controlled = new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve));
    await navigator.serviceWorker.register('${RETRY_WORKER}', { scope: '/' });
    if (!navigator.serviceWorker.controller) {
      await controlled;
    }
  } catch {}
  open();
</script>
`;

/** Path segments that hold credentials; Composer's dev server runs with `fs.strict: false`, so it would serve them. */
const SECRET_SEGMENT = /^(\.env.*|\.secrets|\.git|\.ssh|\.aws|\.npmrc|\.dev\.vars.*|.*\.(pem|key|p12))$/;

const isUnder = (file, dir) => file === dir || file.startsWith(`${dir}/`);

/**
 * Why a request may not reach the dev server, or `undefined` when it may. Decided on the decoded, normalized path so
 * that an encoded or dotted spelling is judged as the file it resolves to.
 */
export const refusal = (method, url, repoRoot = REPO_ROOT) => {
  if (method !== 'GET' && method !== 'HEAD' && !(method === 'POST' && url === LOG_SINK)) {
    return 'method not allowed through the tunnel';
  }
  if (!url.startsWith('/')) {
    return 'invalid path';
  }
  let decoded = url.split(/[?#]/)[0];
  try {
    for (let next = decodeURIComponent(decoded); next !== decoded; next = decodeURIComponent(decoded)) {
      decoded = next;
    }
  } catch {
    return 'invalid path';
  }
  if (/[\\\0]/.test(decoded)) {
    return 'invalid path';
  }
  const normalized = path.posix.normalize(decoded).replace(/^\/+/, '/');
  const lower = normalized.toLowerCase();
  if (BLOCKED_ROUTES.some((route) => isUnder(lower, route))) {
    return 'route not exposed through the tunnel';
  }
  if (lower.split('/').some((segment) => SECRET_SEGMENT.test(segment))) {
    return 'file not exposed through the tunnel';
  }
  if (isUnder(lower, '/@fs') && !isUnder(normalized.slice('/@fs'.length), repoRoot)) {
    return 'file outside the repository';
  }
};

const sameKey = (candidate, key) => {
  const left = Buffer.from(candidate ?? '');
  const right = Buffer.from(key);
  return left.length === right.length && timingSafeEqual(left, right);
};

const cookies = (header = '') =>
  header
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean);

/**
 * Reverse proxy to `target` that answers only callers holding `key`. `log` receives one line as each request starts and
 * ends, so a page that stalls shows which requests never finished.
 */
export const createGuard = ({ target, key, repoRoot = REPO_ROOT, log }) => {
  const origin = new URL(target);
  const prefix = `${COOKIE}=`;

  const authorized = (req) =>
    cookies(req.headers.cookie).some((entry) => entry.startsWith(prefix) && sameKey(entry.slice(prefix.length), key));

  // Vite and storybook reject unknown host names, and the tunnel's is random, so both see their own.
  const upstreamOptions = (req) => {
    const headers = { ...req.headers, host: origin.host };
    const rest = cookies(req.headers.cookie).filter((entry) => !entry.startsWith(prefix));
    delete headers.cookie;
    if (rest.length > 0) {
      headers.cookie = rest.join('; ');
    }
    if (headers.origin) {
      headers.origin = origin.origin;
    }
    return { host: origin.hostname, port: origin.port, method: req.method, path: req.url, headers };
  };

  let lastId = 0;
  let open = 0;
  // The path only: the query can hold the key.
  const logRequest = (req, stream, describe) => {
    if (!log) {
      return;
    }
    const id = ++lastId;
    const start = performance.now();
    const label = `#${id} ${req.method} ${req.url.split('?')[0]}`;
    log(`> ${label} open=${++open}`);
    stream.on('close', () => log(`< ${label} ${describe()} ${Math.round(performance.now() - start)}ms open=${--open}`));
  };

  const server = http.createServer((req, res) => {
    logRequest(req, res, () => `${res.statusCode} ${res.writableFinished ? 'done' : 'ABORTED'}`);
    const deny = (status, message) => {
      res.writeHead(status, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
      res.end(`${message}\n`);
    };

    const [pathname, query = ''] = req.url.split('?');
    const params = query.split('&').filter(Boolean);
    const given = params.find((param) => param.startsWith(`${KEY_PARAM}=`));
    if (given && sameKey(given.slice(KEY_PARAM.length + 1), key)) {
      const rest = params.filter((param) => param !== given).join('&');
      // One leading slash: `//host` would redirect off-site.
      const location = `${pathname.replace(/^\/*/, '/')}${rest ? `?${rest}` : ''}`;
      res.writeHead(200, {
        'content-type': 'text/html',
        'set-cookie': `${prefix}${key}; Path=/; HttpOnly; Secure; SameSite=Lax`,
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      });
      return res.end(openPage(location));
    }
    if (!authorized(req)) {
      return deny(401, 'Open the full link, including its tunnel-key.');
    }
    const reason = refusal(req.method, req.url, repoRoot);
    if (reason) {
      return deny(403, reason);
    }

    if (pathname === RETRY_WORKER) {
      res.writeHead(200, {
        'content-type': 'text/javascript',
        'service-worker-allowed': '/',
        'cache-control': 'no-store',
      });
      return res.end(RETRY_WORKER_SOURCE);
    }

    const hasBody = req.method === 'POST';
    const isViteClient = pathname.endsWith('/@vite/client');
    const forward = () => {
      const options = upstreamOptions(req);
      if (isViteClient) {
        delete options.headers['accept-encoding'];
        delete options.headers['if-none-match'];
      }
      const upstream = http.request(options, (response) => {
        const { 'connection': _connection, 'keep-alive': _keepAlive, ...headers } = response.headers;
        response.on('error', () => res.destroy());
        if (!isViteClient) {
          res.writeHead(response.statusCode, headers);
          return response.pipe(res);
        }
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          const { 'content-length': _length, 'transfer-encoding': _encoding, 'etag': _etag, ...rest } = headers;
          res.writeHead(response.statusCode, rest);
          res.end(Buffer.concat(chunks).toString().replace(HMR_PORT, 'const hmrPort = null;'));
        });
      });
      upstream.on('error', (error) => {
        if (res.headersSent || res.destroyed) {
          return res.destroy();
        }
        // The dev server may close a kept-alive socket just as it is reused; a body is already spent by then.
        return upstream.reusedSocket && !hasBody ? forward() : deny(502, `dev server: ${error.message}`);
      });
      res.on('close', () => upstream.destroy());
      if (hasBody) {
        return req.pipe(upstream);
      }
      req.resume();
      upstream.end();
    };
    forward();
  });

  // Hot reload and storybook's channel are WebSockets.
  server.on('upgrade', (req, socket, head) => {
    logRequest(req, socket, () => 'websocket closed');
    socket.on('error', () => socket.destroy());
    if (!authorized(req) || refusal(req.method, req.url, repoRoot)) {
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n', () => socket.destroy());
    }
    const upstream = http.request(upstreamOptions(req));
    upstream.on('error', () => socket.destroy());
    upstream.on('response', (response) => {
      response.resume();
      socket.end(`HTTP/1.1 ${response.statusCode} Refused\r\nConnection: close\r\n\r\n`, () => socket.destroy());
    });
    upstream.on('upgrade', (response, peer, peerHead) => {
      const lines = [];
      for (let index = 0; index < response.rawHeaders.length; index += 2) {
        lines.push(`${response.rawHeaders[index]}: ${response.rawHeaders[index + 1]}`);
      }
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join('\r\n')}\r\n\r\n`);
      socket.write(peerHead);
      peer.write(head);
      peer.on('error', () => socket.destroy());
      peer.on('close', () => socket.destroy());
      socket.on('close', () => peer.destroy());
      peer.pipe(socket).pipe(peer);
    });
    upstream.end();
  });

  // hostc reuses idle sockets and turns a reset into a 502, which breaks a module graph, so never close them first.
  server.keepAliveTimeout = 0;
  return server;
};

const canConnect = (host, port, timeout = 5_000) =>
  new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
  });

const die = (message) => {
  console.error(message);
  process.exit(1);
};

const main = async () => {
  const { values } = parseArgs({
    options: {
      'port': { type: 'string' },
      'path': { type: 'string', default: '/' },
      'guard-port': { type: 'string', default: '0' },
      'log': { type: 'string' },
      'guard-only': { type: 'boolean', default: false },
    },
  });
  if (!values.port) {
    die(
      'usage: tunnel.mjs --port <dev server port> [--path </?path=/story/…>] [--log <file>] [--guard-only [--guard-port <port>]]',
    );
  }
  if (!(await canConnect('localhost', Number(values.port)))) {
    die(`Nothing is listening on localhost:${values.port}. Start the dev server first.`);
  }
  if (!values['guard-only'] && !existsSync(HOSTC)) {
    die('hostc is not installed. Run `pnpm install` at the repository root.');
  }

  const key = randomBytes(24).toString('base64url');
  const logFile = values.log && createWriteStream(values.log, { flags: 'a' });
  const log = logFile && ((line) => logFile.write(`${new Date().toISOString()} ${line}\n`));
  const guard = createGuard({ target: `http://localhost:${values.port}`, key, log });
  await new Promise((resolve, reject) => {
    guard.on('error', reject);
    guard.listen(Number(values['guard-port']), '127.0.0.1', resolve);
  });
  const guardUrl = `http://127.0.0.1:${guard.address().port}`;
  const link = (base) => {
    const suffix = `/${values.path.replace(/^\/+/, '')}`;
    return `${base}${suffix}${suffix.includes('?') ? '&' : '?'}${KEY_PARAM}=${key}`;
  };
  if (values['guard-only']) {
    console.log(`Guard: ${link(guardUrl)}`);
    return;
  }

  const env = Object.fromEntries(HOSTC_ENV.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])));
  const preload = path.join(path.dirname(fileURLToPath(import.meta.url)), 'proxy.cjs');
  const child = spawn(process.execPath, ['--require', preload, HOSTC, String(guard.address().port)], {
    env: { ...env, NODE_USE_ENV_PROXY: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  // Only the URL is printed: hostc also logs each request path, and the first one carries the key.
  createInterface({ input: child.stdout }).on('line', (line) => {
    const url = stripVTControlCharacters(line).match(/^\s*(https:\/\/\S+)\s+→/)?.[1];
    if (url) {
      console.log(`Tunnel: ${link(url)}`);
    }
  });
  child.on('exit', (code) => process.exit(code ?? 1));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => child.kill('SIGTERM'));
  }
};

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
