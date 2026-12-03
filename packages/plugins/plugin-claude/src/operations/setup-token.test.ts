//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';

import * as NodeShell from '@dxos/compute-runtime/node-shell';
import * as ShellService from '@dxos/compute/ShellService';

import handler from './setup-token.ts';

const TOKEN = 'sk-ant-oat01-AbC_123-xyz';

/**
 * The real Node shell, with a stand-in `claude` first on `PATH`: the real one would open a browser and wait
 * for a person to sign in.
 */
const withClaude = (body: string) => {
  const bin = mkdtempSync(join(tmpdir(), 'fake-claude-'));
  writeFileSync(join(bin, 'claude'), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  return Layer.effect(
    ShellService.ShellService,
    ShellService.ShellService.use((shell) =>
      Effect.succeed<ShellService.Service>({
        spawn: shell.spawn,
        exec: (options) => shell.exec({ ...options, env: { ...options.env, PATH: `${bin}:${process.env.PATH}` } }),
      }),
    ),
  ).pipe(Layer.provide(NodeShell.layer));
};

describe('SetupToken', () => {
  it.effect('returns the token without waiting for claude to exit', () =>
    Effect.gen(function* () {
      const result = yield* handler.handler();
      expect(result).toEqual({ token: TOKEN });
    }).pipe(
      Effect.provide(
        withClaude(`printf 'Opening browser…\\r\\n'; sleep 1; printf '\\033[32m${TOKEN}\\033[39m\\r\\n'; sleep 60`),
      ),
    ),
  );

  it.effect('waits for a token printed in pieces', () =>
    Effect.gen(function* () {
      const result = yield* handler.handler();
      expect(result).toEqual({ token: TOKEN });
    }).pipe(
      Effect.provide(
        withClaude(`printf '${TOKEN.slice(0, 16)}'; sleep 2; printf '${TOKEN.slice(16)}\\r\\n'; sleep 60`),
      ),
    ),
  );

  it.effect('fails when claude exits without printing a token', () =>
    Effect.gen(function* () {
      const exit = yield* handler.handler().pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      expect(String(Exit.isFailure(exit) && exit.cause)).toContain('did not print a token');
    }).pipe(Effect.provide(withClaude('echo "not signed in"; exit 1'))),
  );
});
