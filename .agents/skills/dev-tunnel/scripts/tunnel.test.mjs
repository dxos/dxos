//
// Copyright 2026 DXOS.org
//

// Run: node --test .agents/skills/dev-tunnel/scripts/tunnel.test.mjs

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

import { createGuard, refusal } from './tunnel.mjs';

const KEY = 'test-key';
const ROOT = '/repo';
const cookie = `other=1; dx_tunnel_key=${KEY}`;

let dev;
let guard;
let seen = [];

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const call = (path, { method = 'GET', headers = {}, body: payload } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: guard.address().port, path, method, headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      resolve({ status: res.statusCode, headers: res.headers });
    });
    req.on('error', reject);
    req.end(payload);
  });

before(async () => {
  dev = http.createServer((req, res) => {
    seen.push(req);
    res.write('dev');
    req.pipe(res);
  });
  dev.on('upgrade', (req, socket) => {
    seen.push(req);
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    socket.on('end', () => socket.end());
  });
  await listen(dev);
  guard = createGuard({ target: `http://localhost:${dev.address().port}`, key: KEY, repoRoot: ROOT });
  await listen(guard);
});

after(() => {
  for (const server of [guard, dev]) {
    server.close();
    server.closeAllConnections();
  }
});

test('refuses a caller without the key', async () => {
  seen = [];
  assert.equal((await call('/')).status, 401);
  assert.equal((await call('/?tunnel-key=wrong')).status, 401);
  assert.equal((await call('/', { headers: { cookie: 'dx_tunnel_key=wrong' } })).status, 401);
  assert.equal(seen.length, 0);
});

test('exchanges the key for a cookie and keeps the rest of the query', async () => {
  const res = await call(`/?path=/story/a--b&tunnel-key=${KEY}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.includes('window.location.replace("/?path=/story/a--b")'));
  assert.ok(!res.body.includes(KEY));
  assert.match(res.headers['set-cookie'][0], /HttpOnly; Secure/);
  assert.ok((await call(`//evil.example?tunnel-key=${KEY}`)).body.includes('replace("/evil.example")'));
  const injected = await call(`/</script><script>?tunnel-key=${KEY}`);
  assert.equal(injected.body.match(/<\/script>/g).length, 1);
});

test('serves the retry worker for the whole origin, only with the key', async () => {
  assert.equal((await call('/@dx-tunnel/retry.js')).status, 401);
  const res = await call('/@dx-tunnel/retry.js', { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.equal(res.headers['service-worker-allowed'], '/');
  assert.doesNotThrow(() => new Function(res.body));
});

test('passes browser logs to the log sink, and no other POST', async () => {
  assert.equal((await call('/@dxos-plugin-log/sink', { method: 'POST', body: 'line' })).status, 401);
  const res = await call('/@dxos-plugin-log/sink', { method: 'POST', headers: { cookie }, body: 'line' });
  assert.equal(res.body, 'devline');
  for (const path of ['/', '/@dxos-plugin-log/sink/x', '/@dxos-plugin-log/sink?x', '/api/dev-shell/exec']) {
    assert.equal((await call(path, { method: 'POST', headers: { cookie } })).status, 403);
  }
});

test('proxies as the dev server itself, without leaking the key', async () => {
  seen = [];
  const res = await call('/src/main.tsx?v=1', {
    headers: { cookie, host: 'x.trycloudflare.com', origin: 'https://x' },
  });
  assert.equal(res.body, 'dev');
  assert.equal(seen[0].url, '/src/main.tsx?v=1');
  assert.equal(seen[0].headers.host, `localhost:${dev.address().port}`);
  assert.equal(seen[0].headers.origin, `http://localhost:${dev.address().port}`);
  assert.equal(seen[0].headers.cookie, 'other=1');
});

test('logs each request as it starts and ends, without the key', async () => {
  const lines = [];
  const logged = createGuard({
    target: `http://localhost:${dev.address().port}`,
    key: KEY,
    repoRoot: ROOT,
    log: (line) => lines.push(line),
  });
  await listen(logged);
  try {
    const url = `http://127.0.0.1:${logged.address().port}`;
    await (await fetch(`${url}/a?tunnel-key=${KEY}`, { redirect: 'manual' })).text();
    await (await fetch(`${url}/b?v=1`, { headers: { cookie } })).text();
    while (lines.length < 4) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.match(lines[0], /^> #1 GET \/a open=1$/);
    assert.match(lines[1], /^< #1 GET \/a 200 done \d+ms open=0$/);
    assert.match(lines[3], /^< #2 GET \/b 200 done \d+ms open=0$/);
    assert.ok(!lines.join().includes(KEY));
  } finally {
    logged.close();
    logged.closeAllConnections();
  }
});

test('points hot reload at the public host', async () => {
  const vite = http.createServer((req, res) => res.end('const hmrPort = 9009;\nrest'));
  await listen(vite);
  const proxy = createGuard({ target: `http://localhost:${vite.address().port}`, key: KEY, repoRoot: ROOT });
  await listen(proxy);
  try {
    const res = await fetch(`http://127.0.0.1:${proxy.address().port}/@vite/client`, { headers: { cookie } });
    assert.equal(await res.text(), 'const hmrPort = null;\nrest');
  } finally {
    for (const server of [proxy, vite]) {
      server.close();
      server.closeAllConnections();
    }
  }
});

test('sends a request again when the dev server closes a reused socket', async () => {
  let requests = 0;
  const flaky = http.createServer((req, res) => {
    requests++;
    if (requests === 2) {
      return req.socket.destroy();
    }
    res.end('dev');
  });
  await listen(flaky);
  const proxy = createGuard({ target: `http://localhost:${flaky.address().port}`, key: KEY, repoRoot: ROOT });
  await listen(proxy);
  try {
    const url = `http://127.0.0.1:${proxy.address().port}/`;
    for (let index = 0; index < 2; index++) {
      const res = await fetch(url, { headers: { cookie } });
      assert.equal(res.status, 200);
      assert.equal(await res.text(), 'dev');
    }
    assert.equal(requests, 3);
  } finally {
    for (const server of [proxy, flaky]) {
      server.close();
      server.closeAllConnections();
    }
  }
});

test('upgrades WebSockets only with the key', async () => {
  const upgrade = { connection: 'Upgrade', upgrade: 'websocket' };
  assert.equal((await call('/', { headers: upgrade })).status, 403);
  assert.equal((await call('/', { headers: { ...upgrade, cookie } })).status, 101);
});

test('refuses routes and files that expose the machine', () => {
  for (const url of [
    '/api/dev-shell/exec',
    '/API/dev-shell/exec',
    '//api/dev-shell/exec',
    '/x/../api/dev-shell/exec',
    '/%61pi/agent-claude/run',
    '/__dx/fs/file?path=/repo/.env',
    '/__open-in-editor?file=x',
    '/.env',
    '/.env.local?raw',
    '/@fs/repo/.secrets/gmail.env',
    '/@fs/repo/%2eenv',
    '/@fs/repo/%252eenv',
    '/@fs/repo/key.pem',
    '/@fs/repo/../etc/passwd',
    '/@fs/etc/passwd',
    '/@fs//etc/passwd',
    '/@FS/etc/passwd',
    '/@fs/repository/file',
    '/%zz',
    'http://localhost/api/dev-shell/exec',
  ]) {
    assert.ok(refusal('GET', url, ROOT), url);
  }
  assert.ok(refusal('POST', '/', ROOT));
  for (const url of [
    '/',
    '/@fs/repo/packages/a/src/index.ts?v=2',
    '/@vite/client',
    '/@id/__x00__react',
    '/index.json',
  ]) {
    assert.equal(refusal('GET', url, ROOT), undefined, url);
  }
});
