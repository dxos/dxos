//
// Copyright 2026 DXOS.org
//

import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import { Shell } from '#shell';

import * as ExecRunner from './exec-runner.ts';
import { isLoopback } from './shell-middleware.ts';
import { type Host, startHost, startHttp2Host } from './testing.ts';

describe('shell middleware', () => {
  let root: string;
  let host: Host;

  beforeAll(async () => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-shell-exec-')));
    fs.mkdirSync(path.join(root, 'nested'));
    fs.writeFileSync(path.join(root, 'nested', 'marker.txt'), 'found me\n');
    host = await startHost({ root });
  });

  afterAll(async () => {
    await host.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('runs a script in the root', async ({ expect }) => {
    const result = await Shell.exec({ script: 'pwd' }, { path: host.path });
    expect(result.exitCode).to.eq(0);
    expect(result.stdout.trim()).to.eq(root);
    expect(result.cwd).to.eq(root);
    expect(result.timedOut).to.be.false;
    expect(result.truncated).to.be.false;
  });

  test('runs in a requested subdirectory', async ({ expect }) => {
    const result = await Shell.exec({ script: 'cat marker.txt', cwd: 'nested' }, { path: host.path });
    expect(result.stdout).to.eq('found me\n');
  });

  test('reports a non-zero exit as a result', async ({ expect }) => {
    const result = await Shell.exec({ script: 'echo oops >&2; exit 3' }, { path: host.path });
    expect(result.exitCode).to.eq(3);
    expect(result.stderr.trim()).to.eq('oops');
    expect(result.stdout).to.eq('');
  });

  test('delivers stdin to the script', async ({ expect }) => {
    const result = await Shell.exec({ script: 'cat', stdin: 'piped payload' }, { path: host.path });
    expect(result.stdout).to.eq('piped payload');
  });

  test('a script that ignores stdin still succeeds', async ({ expect }) => {
    // The child closes the pipe under us; an unhandled EPIPE here would take the dev server down.
    const result = await Shell.exec({ script: 'echo hi', stdin: 'x'.repeat(128 * 1024) }, { path: host.path });
    expect(result.exitCode).to.eq(0);
    expect(result.stdout).to.eq('hi\n');
  });

  test('clips output at the host cap', async ({ expect }) => {
    const clipped = await startHost({ root, maxOutputChars: 64 });
    try {
      const result = await Shell.exec({ script: "printf 'a%.0s' {1..200}" }, { path: clipped.path });
      expect(result.truncated).to.be.true;
      expect(result.stdout).to.have.length(64);
    } finally {
      await clipped.close();
    }
  });

  test('kills a script that outruns its timeout, and the group it spawned', async ({ expect }) => {
    // The backgrounded child would write `survivor` after the kill deadline, so its absence is what
    // distinguishes killing the group from killing only the shell. Real time, not a TestClock: the
    // thing under test is an OS process outliving the request.
    const result = await Shell.exec({ script: '(sleep 1; touch survivor) & wait', timeout: 250 }, { path: host.path });
    expect(result.timedOut).to.be.true;
    expect(result.exitCode).to.be.null;
    expect(result.durationMs).to.be.lessThan(10_000);

    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(fs.existsSync(path.join(root, 'survivor')), 'the spawned process group outlived the request').to.be.false;
  });

  test('leaves what the task runner that started the host set out of a script', async ({ expect }) => {
    const bin = path.join(root, 'node_modules', '.bin');
    const original = { ...process.env };
    Object.assign(process.env, {
      MOON_WORKSPACE_ROOT: root,
      MOON_HOME: '/moon-home',
      INIT_CWD: root,
      npm_config_user_agent: 'pnpm',
      PATH: `${bin}${path.delimiter}${original.PATH}`,
    });
    const launched = await startHost({ root });
    try {
      const script = 'echo "$MOON_WORKSPACE_ROOT|$INIT_CWD|$npm_config_user_agent|$MOON_HOME"; echo "$PATH"';
      const [variables, searchPath] = (await Shell.exec({ script }, { path: launched.path })).stdout.split('\n');
      expect(variables).to.eq('|||/moon-home');
      expect(searchPath.split(path.delimiter)).not.to.include(bin);
    } finally {
      await launched.close();
      for (const name of ['MOON_WORKSPACE_ROOT', 'MOON_HOME', 'INIT_CWD', 'npm_config_user_agent', 'PATH']) {
        if (original[name] === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = original[name];
        }
      }
    }
  });

  test('runs scripts after the host holds more descriptors than macOS can spawn with', async ({ expect, skip }) => {
    // A Composer dev server watches ~24k files with one descriptor each; `posix_spawn` rejects any at or above
    // `OPEN_MAX` (10240), so a runner prepared before then is the only thing that can still start a script.
    const runner = ExecRunner.make();
    runner.prepare();
    const crowded = await startHost({ root, runner });
    const descriptors: number[] = [];
    try {
      while (descriptors.length === 0 || descriptors[descriptors.length - 1] < 10_400) {
        try {
          descriptors.push(fs.openSync('/dev/null', 'r'));
        } catch {
          break;
        }
      }
      if (descriptors[descriptors.length - 1] < 10_400) {
        skip('this process cannot open enough descriptors');
      }
      if (process.platform === 'darwin') {
        expect(() => execFileSync('/bin/echo', ['x']), 'the host itself should no longer spawn').toThrow(/EBADF/);
      }

      const result = await Shell.exec({ script: 'echo still running' }, { path: crowded.path });
      expect(result.exitCode).to.eq(0);
      expect(result.stdout).to.eq('still running\n');
    } finally {
      descriptors.forEach((descriptor) => fs.closeSync(descriptor));
      await crowded.close();
    }
  });

  test('refuses a working directory outside the root', async ({ expect }) => {
    await expect(Shell.exec({ script: 'pwd', cwd: '../..' }, { path: host.path })).rejects.toThrow(/refused/);
  });

  test('refuses an empty script', async ({ expect }) => {
    await expect(Shell.exec({ script: '   ' }, { path: host.path })).rejects.toThrow(/refused/);
  });

  test('refuses a request that is not declared as JSON', async ({ expect }) => {
    // The gate that makes the route same-origin-only: a cross-origin page can send text/plain
    // without a preflight, but not application/json.
    const response = await fetch(host.path, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ script: 'echo pwned' }),
    });
    expect(response.status).to.eq(415);
  });

  test('refuses a cross-origin request that declares itself', async ({ expect }) => {
    const response = await fetch(host.path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': 'https://evil.example' },
      body: JSON.stringify({ script: 'echo pwned' }),
    });
    expect(response.status).to.eq(403);
  });

  test('treats an opaque origin as cross-origin', async ({ expect }) => {
    // A sandboxed frame sends `Origin: null`, which is not a parseable URL.
    const response = await fetch(host.path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': 'null' },
      body: JSON.stringify({ script: 'echo pwned' }),
    });
    expect(response.status).to.eq(403);
  });

  // A browser on an HTTPS dev server sends HTTP/2, which names the host in `:authority` and sends no `host`.
  test('checks the origin of an HTTP/2 request', async ({ expect }) => {
    const http2Host = await startHttp2Host({ root });
    try {
      expect(await http2Host.request({ origin: http2Host.origin, script: 'echo ok' })).to.eq(200);
      expect(await http2Host.request({ origin: 'https://evil.example', script: 'echo pwned' })).to.eq(403);
    } finally {
      await http2Host.close();
    }
  });

  test('falls back to the default timeout when the requested one is unusable', async ({ expect }) => {
    // Straight over the wire, since `NaN` reaching `setTimeout` kills the script on the next tick.
    const response = await fetch(host.path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ script: 'echo hi', timeout: 'soon' }),
    });
    const result: Shell.Result = await response.json();
    expect(result.timedOut).to.be.false;
    expect(result.exitCode).to.eq(0);
    expect(result.stdout).to.eq('hi\n');
  });

  test('passes other requests through', async ({ expect }) => {
    const response = await fetch(host.path.replace(Shell.PATH, '/elsewhere'));
    expect(response.status).to.eq(404);
  });

  test('a host without the route reads as not mounted', async ({ expect }) => {
    // The skill's instructions tell the model to report this failure rather than retry it.
    await expect(Shell.exec({ script: 'pwd' }, { path: host.path.replace(Shell.PATH, '/elsewhere') })).rejects.toThrow(
      /not mounted/,
    );
  });

  test('accepts only loopback peers', ({ expect }) => {
    expect(isLoopback('127.0.0.1')).toBe(true);
    expect(isLoopback('::1')).toBe(true);
    expect(isLoopback('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopback('192.168.1.20')).toBe(false);
    expect(isLoopback('::ffff:10.0.0.5')).toBe(false);
    expect(isLoopback(undefined)).toBe(false);
  });
});
