//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '@playwright/test';

import { e2ePreset } from '@dxos/test-utils/playwright';

import { PORT } from './server.ts';

const preset = e2ePreset(import.meta.dirname);

export default defineConfig({
  ...preset,
  workers: 1,
  // The first page load makes the dev server transform the whole app.
  timeout: 300_000,
  // The specs skip every other browser, and the server is not worth starting for that.
  webServer: preset.projects?.some(({ name }) => name === 'chromium')
    ? {
        command: `pnpm vite dev --port ${PORT} --strictPort --configLoader native`,
        cwd: '../../../../apps/composer-app',
        port: PORT,
        reuseExistingServer: false,
        timeout: 300_000,
        // The page polls the debug port, which would only add noise here.
        env: { DX_DEBUG_PORT: 'false', DX_HOST_BRIDGE: 'true' },
      }
    : undefined,
});
