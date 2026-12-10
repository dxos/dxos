//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'ns/ScriptFunction': 'src/ScriptFunction.ts',
    'ns/Templates': 'src/Templates.ts',
    'PipelineSkill': 'src/skills/PipelineSkill.ts',
    'PipelineScripts': 'src/skills/PipelineScripts.ts',
    'PipelineTesting': 'src/testing/pipeline.ts',
    'SupportPipelineSkill': 'src/skills/SupportPipelineSkill.ts',
    'ScriptSkill': 'src/skills/ScriptSkill.ts',
    'ScriptOperationHandlerSet': 'src/operations/ScriptOperationHandlerSet.ts',
    'index': 'src/index.ts',
    'skills': 'src/skills/index.ts',
    'components': 'src/components/index.ts',
    'containers': 'src/containers/index.ts',
    'hooks': 'src/hooks/index.ts',
    'operations': 'src/operations/index.ts',
    'templates': 'src/templates/index.ts',
    'translations': 'src/translations.ts',
    'Settings': 'src/types/Settings.ts',
    'testing': 'src/testing/index.ts',
    'Notebook': 'src/types/Notebook.ts',
    'ScriptCapabilities': 'src/types/ScriptCapabilities.ts',
    'ScriptEvents': 'src/types/ScriptEvents.ts',
    'ScriptOperation': 'src/types/ScriptOperation.ts',
    'types': 'src/types/index.ts',
  },
  jsx: 'react',
  assetsAsFiles: true,
  test: { node: true, storybook: true },
});
