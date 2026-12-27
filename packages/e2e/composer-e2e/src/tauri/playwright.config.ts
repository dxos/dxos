//
// Copyright 2026 DXOS.org
//

import { defineConfig, devices } from '@playwright/test';

import { e2ePreset } from '@dxos/test-utils/playwright';

// The test build serves its own frontend here (`ReleaseChannel::Test` in `src-tauri/src/channel.rs`), so the browser peer
// that `AppManager` opens runs the same build. Set in the config, which every worker loads before a spec.
process.env.DX_E2E_BASE_URL = 'http://localhost:26781';

/**
 * Tests of the real macOS desktop app (see `README.md`):
 *
 *   moon run composer-e2e:e2e-tauri
 *
 * Kept out of `../playwright`, whose config CI runs: these need a Mac with a window server and the app built for
 * automation, and they reach the preview EDGE and Cloudflare RealtimeKit.
 */
export default defineConfig({
  ...e2ePreset(import.meta.dirname),
  // The app's port and data store are fixed, so only one copy of it can run at a time.
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 30_000 },
  // The browser peer of a call; the desktop app is launched by the test itself.
  projects: [
    {
      name: 'tauri',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
      },
    },
  ],
});
