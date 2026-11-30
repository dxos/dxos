//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  jsx: 'react',
  entry: {
    'index': 'src/index.ts',
    'testing/index': 'src/testing/index.ts',
    'translations': 'src/translations.ts',
  },
  test: { node: true, storybook: true },
});
