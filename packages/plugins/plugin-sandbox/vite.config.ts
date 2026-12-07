//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'ns/SandboxSkill': 'src/skills/SandboxSkill.ts',
    'index': 'src/index.ts',
    'skills': 'src/skills/index.ts',
    'components': 'src/components/index.ts',
    'containers': 'src/containers/index.ts',
    'LegacyRepository': 'src/types/LegacyRepository.ts',
    'RepositoryOperation': 'src/types/RepositoryOperation.ts',
    'RepositoryService': 'src/types/RepositoryService.ts',
    'Sandbox': 'src/types/Sandbox.ts',
    'SandboxEvents': 'src/types/SandboxEvents.ts',
    'SandboxOperation': 'src/types/SandboxOperation.ts',
    'SandboxBackend': 'src/types/SandboxBackend.ts',
    'SandboxCapabilities': 'src/types/SandboxCapabilities.ts',
    'Settings': 'src/types/Settings.ts',
    'HttpBackend': 'src/services/HttpBackend.ts',
    'translations': 'src/translations.ts',
    'types': 'src/types/index.ts',
    'vite-plugin': 'src/vite-plugin/index.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true },
});
