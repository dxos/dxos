//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '@playwright/test';

import { e2ePreset } from '@dxos/test-utils/playwright';

import { PERF_PORT } from './perf/server.ts';

/**
 * Dev-server harness config — runs against `vite serve`, not `vite preview`.
 *
 * The webServer command is `pnpm vite --port <port>` (`serve` is vite's default
 * subcommand) on `INITIAL_URL`'s port (4173, or `DX_PERF_PORT`), so the harness
 * needs no second URL constant. The `testMatch` constraint scopes this config
 * to the `dev-*` specs; everything else runs under `playwright.config.ts`.
 *
 * Run with:
 *
 *   DX_PWA=false moon run composer-app:e2e-dev
 *
 * The first run after a `pnpm install` may be slow because vite has to
 * pre-bundle deps from a cold cache; subsequent runs amortize via
 * `node_modules/.vite`.
 */
export default defineConfig({
  ...e2ePreset(import.meta.dirname),
  testMatch: '**/dev-*.spec.ts',
  workers: 1,
  // Dev pre-bundling + per-file transformation can swing wide on a cold cache.
  timeout: 180_000,
  webServer: {
    command: `pnpm vite --port ${PERF_PORT ?? 4173} --strictPort --configLoader native`,
    // Playwright's default is this file's folder, where vite finds neither its config nor the build.
    cwd: '../..',
    port: PERF_PORT ?? 4173,
    reuseExistingServer: false,
    // The harness drives the page itself; a polling debug port would only add network noise.
    env: { DX_DEBUG_PORT: 'false' },
    // Vite pre-bundling on a cold `.vite` cache for composer-app routinely
    // takes ~30 s; `webServer.timeout` is the cap on "wait for `port` to listen".
    timeout: 300_000,
  },
});
