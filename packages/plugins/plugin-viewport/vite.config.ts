//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    introspect: 'src/introspect/index.ts',
    operations: 'src/operations/index.ts',
    skills: 'src/skills/index.ts',
    types: 'src/types/index.ts',
    ViewportIntrospect: 'src/introspect/ViewportIntrospect.ts',
    ViewportOperation: 'src/types/ViewportOperation.ts',
    ViewportService: 'src/types/ViewportService.ts',
  },
  test: { node: true },
});
