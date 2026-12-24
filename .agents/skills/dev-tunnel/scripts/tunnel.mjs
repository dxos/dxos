#!/usr/bin/env node
//
// Copyright 2026 DXOS.org
//

// Shares a local dev server through a Cloudflare quick tunnel, behind a guard that requires a key and
// refuses the dev server's shell, agent and file routes. See ../SKILL.md.

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const EDGE_HOST = 'region1.v2.argotunnel.com';
const EDGE_PORT = 7844;
const KEY_PARAM = 'tunnel-key';
const COOKIE = 'dx_tunnel_key';

/** Dev-server routes that run code, or read and write files, on this machine. */
const BLOCKED_ROUTES = ['/api', '/__dx', '/__open-in-editor', '/__inspect'];

/** Path segments that hold credentials; Composer's dev server runs with `fs.strict: false`, so it would serve them. */
const SECRET_SEGMENT = /^(\.env.*|\.secrets|\.git|\.ssh|\.aws|\.npmrc|\.dev\.vars.*|.*\.(pem|key|p12))$/;

const isUnder = (file, dir) => file === dir || file.startsWith(`${dir}/`);

/**
 * Why a request may not reach the dev server, or `undefined` when it may. Decided on the decoded, normalized path so
 * that an encoded or dotted spelling is judged as the file it resolves to.
 */
export const refusal = (method, url, repoRoot = REPO_ROOT) => {
  if (method !== 'GET' && method !== 'HEAD') {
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

/** Reverse proxy to `target` that answers only callers holding `key`. */
export const createGuard = ({ target, key, repoRoot = REPO_ROOT }) => {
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

  const server = http.createServer((req, res) => {
    const deny = (status, message) => {
      res.writeHead(status, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
      res.end(`${message}\n`);
    };

    const [pathname, query = ''] = req.url.split('?');
    const params = query.split('&').filter(Boolean);
    const given = params.find((param) => param.startsWith(`${KEY_PARAM}=`));
    if (given && sameKey(given.slice(KEY_PARAM.length + 1), key)) {
      const rest = params.filter((param) => param !== given).join('&');
      res.writeHead(302, {
        // One leading slash: `//host` would redirect off-site.
        'location': `${pathname.replace(/^\/*/, '/')}${rest ? `?${rest}` : ''}`,
        'set-cookie': `${prefix}${key}; Path=/; HttpOnly; Secure; SameSite=Lax`,
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      });
      return res.end();
    }
    if (!authorized(req)) {
      return deny(401, 'Open the full link, including its tunnel-key.');
    }
    const reason = refusal(req.method, req.url, repoRoot);
    if (reason) {
      return deny(403, reason);
    }

    const upstream = http.request(upstreamOptions(req), (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
      response.on('error', () => res.destroy());
    });
    upstream.on('error', (error) => (res.headersSent ? res.destroy() : deny(502, `dev server: ${error.message}`)));
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });

  // Hot reload and storybook's channel are WebSockets.
  server.on('upgrade', (req, socket, head) => {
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
      'guard-only': { type: 'boolean', default: false },
    },
  });
  if (!values.port) {
    die('usage: tunnel.mjs --port <dev server port> [--path </?path=/story/…>] [--guard-only [--guard-port <port>]]');
  }
  if (!(await canConnect('localhost', Number(values.port)))) {
    die(`Nothing is listening on localhost:${values.port}. Start the dev server first.`);
  }
  if (!values['guard-only']) {
    if (spawnSync('cloudflared', ['--version']).error) {
      die('cloudflared is not installed. macOS: `brew install cloudflared`. Others: https://pkg.cloudflare.com');
    }
    if (!(await canConnect(EDGE_HOST, EDGE_PORT))) {
      die(
        `This network refuses ${EDGE_HOST}:${EDGE_PORT} (TCP), which every Cloudflare tunnel needs.` +
          (process.env.CLAUDE_CODE_REMOTE ? ' The Claude Code cloud sandbox always does; run this locally.' : ''),
      );
    }
  }

  const key = randomBytes(24).toString('base64url');
  const guard = createGuard({ target: `http://localhost:${values.port}`, key });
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

  // http2 is TCP, which the check above covers; the default, quic, needs UDP as well.
  const args = ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', guardUrl];
  const child = spawn('cloudflared', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let output = '';
  let url;
  let announced = false;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    if (announced) {
      return;
    }
    output += chunk;
    url ??= output.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
    if (url && output.includes('Registered tunnel connection')) {
      announced = true;
      console.log(`Tunnel: ${link(url)}`);
    }
  });
  child.on('exit', (code) => {
    if (!announced) {
      console.error(output);
    }
    process.exit(code ?? 1);
  });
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
