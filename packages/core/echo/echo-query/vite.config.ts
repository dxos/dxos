//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    filter: 'src/filter/index.ts',
    oql: 'src/oql/index.ts',
    parser: 'src/parser/index.ts',
  },
  test: { node: true },
});
