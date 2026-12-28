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
    Publication: 'src/types/Publication.ts',
  },
  test: { node: true },
});
