//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'ns/Extensions': 'src/Extensions.ts',
    'index': 'src/index.ts',
    'extensions': 'src/extensions/index.ts',
    'operations': 'src/operations/index.ts',
    'skills': 'src/skills/index.ts',
    'testing': 'src/testing/index.ts',
    'translations': 'src/translations.ts',
    'TextMerge': 'src/file-sync/TextMerge.ts',
    'Authorship': 'src/types/Authorship.ts',
    'GitHubCapabilities': 'src/types/GitHubCapabilities.ts',
    'GitHubMount': 'src/mount/GitHubMount.ts',
    'GitHubEvents': 'src/types/GitHubEvents.ts',
    'GitHubOperation': 'src/types/GitHubOperation.ts',
    'Walkthrough': 'src/types/Walkthrough.ts',
    'types': 'src/types/index.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true, workerd: true },
});
