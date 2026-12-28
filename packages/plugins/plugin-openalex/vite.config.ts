//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    OpenAlexCapabilities: 'src/types/OpenAlexCapabilities.ts',
    OpenAlexMount: 'src/mount/OpenAlexMount.ts',
    Settings: 'src/types/Settings.ts',
    translations: 'src/translations.ts',
    types: 'src/types/index.ts',
    Work: 'src/types/Work.ts',
  },
  test: { node: true },
});
