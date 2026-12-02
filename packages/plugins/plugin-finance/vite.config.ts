//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    Analytics: 'src/analytics/Analytics.ts',
    components: 'src/components/index.ts',
    containers: 'src/containers/index.ts',
    Finance: 'src/types/Finance.ts',
    FinanceOperation: 'src/types/FinanceOperation.ts',
    FinanceSkill: 'src/skills/FinanceSkill.ts',
    Ledger: 'src/ledger/Ledger.ts',
    operations: 'src/operations/index.ts',
    skills: 'src/skills/index.ts',
    testing: 'src/testing/index.ts',
    translations: 'src/translations.ts',
    types: 'src/types/index.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true },
});
