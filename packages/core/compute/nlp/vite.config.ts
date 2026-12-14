//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    local: 'src/parse-local.ts',
    testing: 'src/testing/index.ts',
  },
  test: { node: true },
});
