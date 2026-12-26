//
// Copyright 2026 DXOS.org
//

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { DEFAULT_URL, readCredentials, storeCredentials, userFile } from './credentials.ts';

describe('credentials', () => {
  let root: string;
  let home: string;
  let workspaceRoot: string;
  beforeEach(() => {
    root = realpathSync(mkdtempSync(path.join(tmpdir(), 'qa-credentials-')));
    home = path.join(root, 'home');
    workspaceRoot = path.join(root, 'checkout');
    mkdirSync(path.join(workspaceRoot, '.secrets'), { recursive: true });
    execFileSync('git', ['init', '--quiet'], { cwd: workspaceRoot });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const writeSecrets = (text: string) => writeFileSync(path.join(workspaceRoot, '.secrets', 'qa.env'), text);

  test('a stored token is found from any checkout, and the environment and the checkout go before it', ({ expect }) => {
    expect(readCredentials({ workspaceRoot, env: {}, home })).toBeUndefined();
    storeCredentials({ url: 'https://qa.test', token: 'stored' }, home);
    expect(readCredentials({ workspaceRoot, env: {}, home })).toEqual({ url: 'https://qa.test', token: 'stored' });
    writeSecrets('DX_QA_TOKEN=checkout\n');
    expect(readCredentials({ workspaceRoot, env: {}, home })).toEqual({ url: DEFAULT_URL, token: 'checkout' });
    expect(readCredentials({ workspaceRoot, env: { DX_QA_TOKEN: 'env' }, home })?.token).toBe('env');
  });

  test('an address in a checkout is not used for the stored token', ({ expect }) => {
    storeCredentials({ url: 'https://qa.test', token: 'stored' }, home);
    writeSecrets('DX_QA_URL=https://elsewhere.test\nDX_QA_TOKEN=\n');
    expect(readCredentials({ workspaceRoot, env: {}, home })).toEqual({ url: 'https://qa.test', token: 'stored' });
  });

  test('a place that cannot be read is no problem when one before it has a token', ({ expect }) => {
    mkdirSync(userFile(home), { recursive: true });
    writeSecrets('DX_QA_TOKEN=checkout\n');
    expect(readCredentials({ workspaceRoot, env: {}, home })?.token).toBe('checkout');
  });

  test('a new token replaces the last one and leaves no other file', ({ expect }) => {
    storeCredentials({ url: DEFAULT_URL, token: 'first' }, home);
    const file = storeCredentials({ url: DEFAULT_URL, token: 'second' }, home);
    expect(readCredentials({ workspaceRoot, env: {}, home })?.token).toBe('second');
    expect(readdirSync(path.dirname(file))).toEqual(['qa.env']);
  });

  test('the file is for this user only, also when it was open to others before', ({ expect }) => {
    mkdirSync(path.dirname(userFile(home)), { recursive: true });
    writeFileSync(userFile(home), '', { mode: 0o644 });
    const file = storeCredentials({ url: DEFAULT_URL, token: 'stored' }, home);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });
});
