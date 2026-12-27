//
// Copyright 2026 DXOS.org
//

import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

/**
 * Path to the `dx` bash wrapper in this package. Tests spawn this rather
 * than importing `bin.ts` directly so they exercise the exact same entry
 * point a user runs, including the `--conditions=source` resolution done
 * by the wrapper.
 */
export const dxBin = path.resolve(dirname, '../../bin/dx');

export type RunDxOptions = {
  /**
   * If set, HOME is redirected to a throwaway tmp dir so the CLI operates
   * on an empty data root (no HALO identity, no keyring, no spaces).
   * `PROTO_HOME` and `PATH` are preserved from the outer process so the
   * bash wrapper can still find `bun` via proto shims.
   */
  isolateHome?: boolean;

  /**
   * Override HOME to a specific path (takes precedence over `isolateHome`).
   * Useful when the caller wants to inspect files in the HOME afterwards.
   */
  home?: string;

  /** Extra env vars to merge on top of process.env. */
  env?: Record<string, string>;

  /** Subprocess timeout in ms (default 30s). */
  timeout?: number;

  /** Stdin contents (for commands that read from stdin). */
  input?: string;
};

export type RunDxResult = {
  stdout: string;
  stderr: string;
  status: number | null;
  /** The HOME used — a tmp dir when `isolateHome` was set, otherwise the caller's. */
  home: string;
};

const resolveEnvironment = (options: RunDxOptions): { home: string; env: NodeJS.ProcessEnv } => {
  const home =
    options.home ??
    (options.isolateHome ? fs.mkdtempSync(path.join(os.tmpdir(), 'dx-test-')) : (process.env.HOME ?? ''));

  return {
    home,
    env: {
      ...process.env,
      HOME: home,
      // Preserve proto so the `./bin/dx` bash wrapper can resolve `bun`.
      PROTO_HOME: process.env.PROTO_HOME ?? path.join(process.env.HOME ?? '', '.proto'),
      PATH: process.env.PATH ?? '',
      DX_DEBUG: 'error',
      // A developer's own setting would send every one of these tests to their running app.
      DX_HOST: '',
      NO_COLOR: '1',
      // These assertions are about the CLI's own stdout: proto's shims switch to an NDJSON
      // reporter when they detect an agent environment (`AI_AGENT`) and announce that on stdout,
      // once per HOME — which every isolated HOME here is.
      PROTO_REPORTER: 'text',
      ...options.env,
    },
  };
};

/**
 * Spawn `./bin/dx` with the given args. Returns a plain result struct so the
 * caller can assert on exit code + streams without dealing with Effect.
 *
 * The caller is responsible for cleanup when using `isolateHome: true` —
 * the helper returns `home` so the test can `fs.rmSync(home, { recursive, force })`.
 * If cleanup is inconvenient, wrap the call in a `try/finally`.
 */
export const runDx = (args: string[], options: RunDxOptions = {}): RunDxResult => {
  const { home, env } = resolveEnvironment(options);
  const result = spawnSync(dxBin, args, {
    encoding: 'utf8',
    timeout: options.timeout ?? 30_000,
    input: options.input,
    env,
  });

  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    status: result.status,
    home,
  };
};

/** {@link runDx} without blocking this process, for a test that serves what the command connects to. */
export const runDxAsync = (args: string[], options: Omit<RunDxOptions, 'input'> = {}): Promise<RunDxResult> => {
  const { home, env } = resolveEnvironment(options);
  return new Promise((resolve) => {
    execFile(dxBin, args, { timeout: options.timeout ?? 30_000, env }, (error, stdout, stderr) => {
      const status = !error ? 0 : typeof error.code === 'number' ? error.code : null;
      resolve({ stdout, stderr, status, home });
    });
  });
};

/**
 * Convenience: runs a callback against an isolated HOME, then cleans up.
 */
export const withIsolatedHome = <T>(fn: (home: string) => T): T => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-test-'));
  try {
    return fn(home);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
};

/**
 * Heuristic: does stderr contain a genuine Error / stack trace (as opposed
 * to warnings)? Used by tests that assert the CLI exits cleanly.
 */
export const hasErrorTrace = (stderr: string): boolean => /^Error\b|^\s+at [^\s].+:\d+:\d+$/m.test(stderr);
