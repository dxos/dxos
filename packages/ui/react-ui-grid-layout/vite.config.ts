//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    // The grid's model without its view and editor, so a module that only reads or writes a grid (a schema, a
    // parser) does not pull React into its import chain.
    model: 'src/grid/index.ts',
    translations: 'src/translations.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true },
});
