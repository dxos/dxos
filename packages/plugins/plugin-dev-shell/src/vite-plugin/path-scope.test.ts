//
// Copyright 2026 DXOS.org
//

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import { resolveRoot, resolveWithin } from './path-scope.ts';

describe('resolveWithin', () => {
  let root: string;

  beforeAll(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-shell-scope-')));
    fs.mkdirSync(path.join(root, 'nested', 'deep'), { recursive: true });
    fs.symlinkSync(os.tmpdir(), path.join(root, 'escape-link'));
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('defaults to the root', ({ expect }) => {
    expect(resolveWithin(root)).to.eq(root);
    expect(resolveWithin(root, '')).to.eq(root);
  });

  test('resolves a subdirectory', ({ expect }) => {
    expect(resolveWithin(root, 'nested/deep')).to.eq(path.join(root, 'nested', 'deep'));
  });

  test('refuses a path outside the root', ({ expect }) => {
    expect(() => resolveWithin(root, '..')).to.throw(/outside/);
    expect(() => resolveWithin(root, '../..')).to.throw(/outside/);
  });

  test('refuses a symlink that leaves the root', ({ expect }) => {
    expect(() => resolveWithin(root, 'escape-link')).to.throw(/outside/);
  });

  test('holds everything when the root is the whole disk', ({ expect }) => {
    expect(resolveWithin('/', root)).to.eq(root);
  });

  test('refuses a directory that does not exist', ({ expect }) => {
    expect(() => resolveWithin(root, 'nope')).to.throw(/does not exist/);
  });
});

describe('resolveRoot', () => {
  let host: string;
  let folder: string;

  beforeAll(() => {
    host = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-shell-host-')));
    folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-shell-folder-')));
    fs.writeFileSync(path.join(folder, 'file.txt'), '');
  });

  afterAll(() => {
    fs.rmSync(host, { recursive: true, force: true });
    fs.rmSync(folder, { recursive: true, force: true });
  });

  test('defaults to the host root, and takes another existing folder', ({ expect }) => {
    expect(resolveRoot(host)).to.eq(host);
    expect(resolveRoot(host, folder)).to.eq(folder);
  });

  test('refuses a relative path, a missing folder and a file', ({ expect }) => {
    expect(() => resolveRoot(host, 'nested')).to.throw(/absolute/);
    expect(() => resolveRoot(host, path.join(folder, 'missing'))).to.throw(/does not exist/);
    expect(() => resolveRoot(host, path.join(folder, 'file.txt'))).to.throw(/does not exist/);
  });
});
