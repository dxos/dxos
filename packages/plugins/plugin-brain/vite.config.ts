//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    BrainSkill: 'src/skills/BrainSkill.ts',
    BrainOperationHandlerSet: 'src/operations/BrainOperationHandlerSet.ts',
    index: 'src/index.ts',
    operations: 'src/operations/index.ts',
    skills: 'src/skills/index.ts',
    translations: 'src/translations.ts',
    containers: 'src/containers/index.ts',
    BrainCapabilities: 'src/types/BrainCapabilities.ts',
    BrainEvents: 'src/types/BrainEvents.ts',
    ArticleInsights: 'src/types/ArticleInsights.ts',
    BrainOperation: 'src/types/BrainOperation.ts',
    BrainSettings: 'src/types/BrainSettings.ts',
    BrainSurface: 'src/types/BrainSurface.ts',
    ConversationRoutine: 'src/ConversationRoutine.ts',
    RemoteFactStorePlugin: 'src/RemoteFactStorePlugin.ts',
    types: 'src/types/index.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true },
});
