//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: { index: 'src/index.ts' },
  // The host needs a real Worker.
  test: { browser: { browsers: ['chromium'], include: ['**/src/**/*.browser.test.ts'] } },
});
