//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    MountSkill: 'src/skills/MountSkill.ts',
    OrmCapabilities: 'src/types/OrmCapabilities.ts',
    skills: 'src/skills/index.ts',
    types: 'src/types/index.ts',
  },
  test: { node: true },
});
