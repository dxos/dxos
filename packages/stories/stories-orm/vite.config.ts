//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: { index: 'src/index.ts', testing: 'src/testing.ts' },
  jsx: 'react',
  test: { node: true, storybook: { timeout: 60_000 } },
});
