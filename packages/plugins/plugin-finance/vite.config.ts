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
    CompanyOperation: 'src/types/CompanyOperation.ts',
    FinanceOperation: 'src/types/FinanceOperation.ts',
    FinanceSkill: 'src/skills/FinanceSkill.ts',
    Ledger: 'src/ledger/Ledger.ts',
    operations: 'src/operations/index.ts',
    PriceSource: 'src/types/PriceSource.ts',
    Research: 'src/sources/Research.ts',
    skills: 'src/skills/index.ts',
    testing: 'src/testing/index.ts',
    translations: 'src/translations.ts',
    types: 'src/types/index.ts',
  },
  jsx: 'react',
  // The portfolio article boots a client and seeds a space before its play test, which runs past the 15s default.
  test: { node: true, storybook: { timeout: 45_000 } },
});
