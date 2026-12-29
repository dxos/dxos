//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { type Host, startHost } from '../vite-plugin/testing.ts';
import * as DevServerMachine from './DevServerMachine.ts';
import * as Shell from './Shell.ts';

describe('DevServerMachine', () => {
  let root: string;
  let host: Host;

  beforeAll(async () => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-server-machine-')));
    host = await startHost({ root });
  });

  afterAll(async () => {
    await host.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const machine = () => DevServerMachine.make({ origin: host.path.slice(0, -Shell.PATH.length) });

  test('runs a command with its environment and stdin', async ({ expect }) => {
    const result = await EffectEx.runPromise(
      machine().exec({ command: 'printf "%s:" "$GREETING"; cat', env: { GREETING: "it's me" }, stdin: 'piped' }),
    );
    expect(result).toMatchObject({ stdout: "it's me:piped", exitCode: 0, success: true, cwd: root });
  });

  test('writes, reads and lists files', async ({ expect }) => {
    const bytes = new Uint8Array([0, 1, 2, 255]);
    const result = await EffectEx.runPromise(
      Effect.gen(function* () {
        const host = machine();
        yield* host.writeFile('nested/data.bin', bytes);
        yield* host.writeFile('nested/note.txt', new TextEncoder().encode('hello'));
        const binary = yield* host.readFile('nested/data.bin');
        const text = yield* host.readFile('nested/note.txt');
        const entries = yield* host.listFiles('nested');
        return { binary, text, entries };
      }),
    );
    expect([...result.binary.bytes]).toEqual([...bytes]);
    expect(result.binary.type).toBe('application/octet-stream');
    expect(new TextDecoder().decode(result.text.bytes)).toBe('hello');
    expect(result.text.type).toBe('text/plain');
    expect([...result.entries].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: 'data.bin', type: 'file', size: 4 },
      { name: 'note.txt', type: 'file', size: 5 },
    ]);
  });

  test('refuses a file outside the root, and reports a missing one', async ({ expect }) => {
    await expect(EffectEx.runPromise(machine().writeFile('../escape.txt', new Uint8Array([1])))).rejects.toThrow(
      /outside the configured root/,
    );
    expect(fs.existsSync(path.join(root, '..', 'escape.txt'))).toBe(false);
    await expect(EffectEx.runPromise(machine().readFile('ghost.txt'))).rejects.toThrow(/no such file/);
  });

  test('refuses writes that a symlink would carry out of the root', async ({ expect }) => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-dev-server-outside-'));
    fs.writeFileSync(path.join(outside, 'kept.txt'), 'kept');
    fs.symlinkSync(path.join(outside, 'kept.txt'), path.join(root, 'link-file'));
    fs.symlinkSync(path.join(outside, 'created.txt'), path.join(root, 'link-dangling'));
    fs.symlinkSync(outside, path.join(root, 'link-dir'));
    const write = (file: string) => EffectEx.runPromise(machine().writeFile(file, new Uint8Array([1])));

    await expect(write('link-file')).rejects.toThrow();
    await expect(write('link-dangling')).rejects.toThrow();
    await expect(write('link-dir/new/file.txt')).rejects.toThrow();
    expect(fs.readFileSync(path.join(outside, 'kept.txt'), 'utf8')).toBe('kept');
    expect(fs.existsSync(path.join(outside, 'created.txt'))).toBe(false);
    expect(fs.existsSync(path.join(outside, 'new'))).toBe(false);
    fs.rmSync(outside, { recursive: true, force: true });
  });

  test('lists a directory holding a dangling symlink', async ({ expect }) => {
    fs.mkdirSync(path.join(root, 'with-link'));
    fs.writeFileSync(path.join(root, 'with-link', 'real.txt'), 'abc');
    fs.symlinkSync(path.join(root, 'nowhere'), path.join(root, 'with-link', 'broken'));
    const entries = await EffectEx.runPromise(machine().listFiles('with-link'));
    expect([...entries].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: 'broken', type: 'file' },
      { name: 'real.txt', type: 'file', size: 3 },
    ]);
  });

  test('an absolute path as the id is the machine held to that directory', async ({ expect }) => {
    const provider = DevServerMachine.provider({ origin: host.path.slice(0, -Shell.PATH.length) });
    const get = (id: string) => EffectEx.runPromise(provider.get({ provider: provider.id, id }));
    const directory = path.join(root, 'project');
    fs.mkdirSync(directory);

    const project = await get(directory);
    expect(project.info).toMatchObject({ provider: provider.id, id: directory });
    await EffectEx.runPromise(project.writeFile('note.txt', new TextEncoder().encode('here')));
    expect(fs.readFileSync(path.join(directory, 'note.txt'), 'utf8')).toBe('here');
    expect((await EffectEx.runPromise(project.exec({ command: 'pwd' }))).stdout.trim()).toBe(directory);
    fs.writeFileSync(path.join(root, 'beside.txt'), 'not the project');
    await expect(EffectEx.runPromise(project.readFile('../beside.txt'))).rejects.toThrow(/outside/);

    const missing = await get(path.join(root, 'no-such-directory'));
    await expect(EffectEx.runPromise(missing.readFile('note.txt'))).rejects.toThrow(/no-such-directory/);
    await expect(get('project')).rejects.toThrow(/No .* machine 'project'/);
  });

  test('cannot stream a process', async ({ expect }) => {
    const exit = await EffectEx.runPromise(Effect.exit(Effect.scoped(machine().spawn({ command: 'cat' }))));
    expect(Exit.isFailure(exit)).toBe(true);
  });
});
