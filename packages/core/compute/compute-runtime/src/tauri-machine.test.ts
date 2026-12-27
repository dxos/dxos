//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import * as fsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as MachineService from '@dxos/compute/MachineService';

import * as TauriMachine from './tauri-machine.ts';

/** The shell plugin's `Command`, over a real `bash -c`, as the desktop app's scoped command runs it. */
const createCommand: TauriMachine.CreateCommand = async (script, { cwd, env }) => {
  const stdout = new EventEmitter();
  const stderr = new EventEmitter();
  const events = new EventEmitter();
  return {
    stdout: { on: (event, listener) => stdout.on(event, listener) },
    stderr: { on: (event, listener) => stderr.on(event, listener) },
    on: (
      event: 'close' | 'error',
      listener: ((payload: { code: number | null; signal: number | null }) => void) | ((error: string) => void),
    ) => events.on(event, listener),
    spawn: async () => {
      const child = spawn('bash', ['-c', script], { cwd, env: { ...process.env, ...env } });
      child.stdout.on('data', (chunk: Buffer) => stdout.emit('data', new Uint8Array(chunk)));
      child.stderr.on('data', (chunk: Buffer) => stderr.emit('data', new Uint8Array(chunk)));
      child.on('close', (code, signal) => events.emit('close', { code, signal: signal === null ? null : 9 }));
      return {
        pid: child.pid ?? 0,
        write: (data) => new Promise<void>((resolve) => child.stdin.write(data, () => resolve())),
        kill: async () => void child.kill('SIGKILL'),
      };
    },
  };
};

/** The fs plugin, over this machine's own filesystem. */
const filesystem = async (): Promise<TauriMachine.Filesystem> => ({
  readFile: async (path) => new Uint8Array(await fsp.readFile(path)),
  writeFile: (path, data) => fsp.writeFile(path, data),
  mkdir: async (path, options) => void (await fsp.mkdir(path, options)),
  readDir: async (path) =>
    (await fsp.readdir(path, { withFileTypes: true })).map((entry) => ({
      name: entry.name,
      isDirectory: entry.isDirectory(),
    })),
  stat: (path) => fsp.stat(path),
});

const layer = TauriMachine.layer({ createCommand, filesystem });

describe('TauriMachine', () => {
  it.live(
    'runs a command with its environment and stdin, and never waits on an open stdin',
    Effect.fn(function* ({ expect }) {
      const withInput = yield* MachineService.exec({
        command: 'printf "%s:" "$GREETING"; cat',
        env: { GREETING: 'hi' },
        stdin: 'piped',
      });
      expect(withInput).toMatchObject({ stdout: 'hi:piped', exitCode: 0, success: true });
      const withoutInput = yield* MachineService.exec({ command: 'cat; echo done' });
      expect(withoutInput.stdout).toBe('done\n');
    }, Effect.provide(layer)),
  );

  it.live(
    'refuses a stdin too large for the command line',
    Effect.fn(function* ({ expect }) {
      const exit = yield* MachineService.exec({ command: 'cat', stdin: 'x'.repeat(200 * 1024) }).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
    }, Effect.provide(layer)),
  );

  it.live(
    'kills a command that runs past its timeout',
    Effect.fn(function* ({ expect }) {
      const result = yield* MachineService.exec({ command: 'sleep 30', timeout: 200 });
      expect(result).toMatchObject({ exitCode: -1, success: false, timedOut: true });
    }, Effect.provide(layer)),
  );

  it.live(
    'streams a spawned process and kills it with its scope',
    Effect.fn(function* ({ expect }) {
      const output = yield* Effect.scoped(
        Effect.gen(function* () {
          const child = yield* MachineService.spawn({ command: 'echo', args: ["it's", 'fine'] });
          return yield* Effect.promise(() => new Response(child.stdout).text());
        }),
      );
      expect(output).toBe("it's fine\n");
    }, Effect.provide(layer)),
  );

  it.live(
    'reads, writes and lists files through the fs plugin',
    Effect.fn(function* ({ expect }) {
      const machine = yield* MachineService.host;
      const dir = join(tmpdir(), `dx-tauri-machine-${crypto.randomUUID()}`);
      const bytes = new Uint8Array([0, 1, 2, 255]);
      yield* machine.writeFile(join(dir, 'data.bin'), bytes);
      const read = yield* machine.readFile(join(dir, 'data.bin'));
      expect([...read.bytes]).toEqual([...bytes]);
      expect(yield* machine.listFiles(dir)).toEqual([{ name: 'data.bin', type: 'file', size: 4 }]);
      yield* Effect.promise(() => fsp.rm(dir, { recursive: true, force: true }));
    }, Effect.provide(layer)),
  );
});
