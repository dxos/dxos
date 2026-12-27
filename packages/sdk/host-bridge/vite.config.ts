//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'index': 'src/index.ts',
    'vite-plugin': 'src/vite-plugin/index.ts',
  },
  test: { node: true },
});
