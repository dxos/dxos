//
// Copyright 2026 DXOS.org
//

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { DEFAULT_URL, findCheckout, readSecrets, resolveCredentials } from './credentials.ts';

describe('resolveCredentials', () => {
  test('a stored token never goes to an address from a file or the environment', ({ expect }) => {
    const other = { DX_QA_URL: 'https://elsewhere.test', DX_QA_TOKEN: 'other' };
    expect(resolveCredentials({ token: 'stored', environment: other, files: [other] })).toEqual({
      url: DEFAULT_URL,
      token: 'stored',
    });
  });

  test('a token goes to the address beside it, not to one from another place', ({ expect }) => {
    expect(
      resolveCredentials({ environment: { DX_QA_TOKEN: 'env' }, files: [{ DX_QA_URL: 'https://elsewhere.test' }] }),
    ).toEqual({
      url: DEFAULT_URL,
      token: 'env',
    });
    const files = [{ DX_QA_URL: 'https://elsewhere.test' }, { DX_QA_URL: 'https://qa.test', DX_QA_TOKEN: 'file' }];
    expect(resolveCredentials({ environment: {}, files })).toEqual({ url: 'https://qa.test', token: 'file' });
  });

  test('the address in the environment is used for a token from a file', ({ expect }) => {
    const files = [{ DX_QA_URL: 'https://old.test', DX_QA_TOKEN: 'file' }];
    expect(resolveCredentials({ environment: { DX_QA_URL: 'https://new.test' }, files })).toEqual({
      url: 'https://new.test',
      token: 'file',
    });
  });

  test('the address the user set is used for any token', ({ expect }) => {
    const environment = { DX_QA_URL: 'https://qa.test', DX_QA_TOKEN: 'env' };
    expect(resolveCredentials({ url: 'http://localhost:1', environment, files: [] })?.url).toBe('http://localhost:1');
  });

  test('there are none without a token', ({ expect }) => {
    const none = { DX_QA_URL: 'https://qa.test', DX_QA_TOKEN: '' };
    expect(resolveCredentials({ environment: none, files: [none] })).toBeUndefined();
  });
});

describe('readSecrets', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'vscode-qa-'));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  const write = async (file: string, text: string) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  };

  test('a worktree uses its own file, and then that of the primary checkout', async ({ expect }) => {
    await write('main/.git/worktrees/one/commondir', '../..\n');
    await write('main/.secrets/qa.env', 'DX_QA_TOKEN=primary\n');
    await write('one/.git', `gitdir: ${path.join(root, 'main/.git/worktrees/one')}\n`);
    await write('one/packages/a/index.ts', '');
    const checkout = await findCheckout(path.join(root, 'one/packages/a'));
    expect(checkout).toBe(path.join(root, 'one'));
    expect(await readSecrets([path.join(root, 'one')], root)).toEqual([{ DX_QA_TOKEN: 'primary' }]);
    await write('one/.secrets/qa.env', 'DX_QA_TOKEN=own\n');
    expect((await readSecrets([path.join(root, 'one')], root))[0]).toEqual({ DX_QA_TOKEN: 'own' });
  });

  test('the login of the command line is used after the files of every checkout', async ({ expect }) => {
    await write('empty/.git/HEAD', '');
    await write('main/.git/HEAD', '');
    await write('main/.secrets/qa.env', 'DX_QA_TOKEN=own\n');
    await write('.config/dxos/qa.env', 'DX_QA_TOKEN=stored\n');
    expect(await readSecrets([path.join(root, 'empty'), path.join(root, 'main')], root)).toEqual([
      { DX_QA_TOKEN: 'own' },
      { DX_QA_TOKEN: 'stored' },
    ]);
  });

  test('a checkout without secrets has none', async ({ expect }) => {
    await write('main/.git/HEAD', '');
    expect(await readSecrets([path.join(root, 'main')], root)).toEqual([]);
  });
});
