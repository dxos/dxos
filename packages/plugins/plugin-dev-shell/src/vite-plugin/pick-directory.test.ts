//
// Copyright 2026 DXOS.org
//

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import { pickDirectory } from '#shell';

import { type Host, startHost } from './testing.ts';

// A stand-in `osascript` answers for the person at the dialog; the route, the script and its arguments are the real ones.
describe('pickDirectory', () => {
  const originalPath = process.env.PATH;
  let root: string;
  let host: Host;

  const answer = (body: string) =>
    fs.writeFileSync(path.join(root, 'bin', 'osascript'), `#!/bin/sh\n${body}\n`, { mode: 0o755 });

  beforeAll(async () => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-shell-pick-')));
    fs.mkdirSync(path.join(root, 'bin'));
    fs.mkdirSync(path.join(root, `it's "here"`));
    process.env.PATH = `${path.join(root, 'bin')}${path.delimiter}${originalPath}`;
    host = await startHost({ root });
  });

  afterAll(async () => {
    process.env.PATH = originalPath;
    await host?.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('opens at the current folder and returns the chosen one', async ({ expect }) => {
    answer('for last; do :; done; printf "%s/\\n" "$last"');
    const current = path.join(root, `it's "here"`);
    expect(await pickDirectory(current, { path: host.path })).toEqual(current);
  });

  test('opens at a current folder whose name holds a newline', async ({ expect }) => {
    answer('for last; do :; done; printf "%s/\\n" "$last"');
    const current = path.join(root, 'alpha\nbeta');
    fs.mkdirSync(current);
    expect(await pickDirectory(current, { path: host.path })).toEqual(current);
  });

  test('opens at the home folder when the current one does not exist', async ({ expect }) => {
    answer('for last; do :; done; printf "%s/\\n" "$last"');
    expect(await pickDirectory(path.join(root, 'missing'), { path: host.path })).toEqual(os.homedir());
  });

  test('a cancelled dialog chooses nothing', async ({ expect }) => {
    answer('echo');
    expect(await pickDirectory(undefined, { path: host.path })).toBeUndefined();
  });

  test('a dialog that cannot open is an error', async ({ expect }) => {
    answer('echo "no window server" >&2; exit 1');
    await expect(pickDirectory(undefined, { path: host.path })).rejects.toThrow('the folder dialog failed');
  });
});
