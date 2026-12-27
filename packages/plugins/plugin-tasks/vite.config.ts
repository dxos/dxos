//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    TasksOperationHandlerSet: 'src/operations/TasksOperationHandlerSet.ts',
    index: 'src/index.ts',
    components: 'src/components/index.ts',
    containers: 'src/containers/index.ts',
    operations: 'src/operations/index.ts',
    skills: 'src/skills/index.ts',
    translations: 'src/translations.ts',
    Journal: 'src/types/Journal.ts',
    OutlineOperation: 'src/types/OutlineOperation.ts',
    OutlineSkill: 'src/skills/OutlineSkill.ts',
    RemoteSessionOperation: 'src/types/RemoteSessionOperation.ts',
    TaskOperation: 'src/types/TaskOperation.ts',
    TaskSetView: 'src/types/TaskSetView.ts',
    TasksCapabilities: 'src/types/TasksCapabilities.ts',
    TasksEvents: 'src/types/TasksEvents.ts',
    TasksUtil: 'src/types/TasksUtil.ts',
    types: 'src/types/index.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true, workerd: true },
});
