//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'ns/TracePanel': 'src/TracePanel.ts',
    'ns/Hooks': 'src/Hooks.ts',
    'ns/Extensions': 'src/Extensions.ts',
    'ns/Chat': 'src/Chat.ts',
    'ns/ChatPlane': 'src/ChatPlane.ts',
    'ns/ChatRequest': 'src/ChatRequest.ts',
    'Chat': 'src/components/Chat/index.ts',
    'TracePanel': 'src/containers/TracePanel/TracePanel.tsx',
    'AssistantSkill': 'src/skills/assistant/AssistantSkill.ts',
    'PluginManagerSkill': 'src/skills/plugin-manager/PluginManagerSkill.ts',
    'RepositorySkill': 'src/skills/repository/RepositorySkill.ts',
    'TurnReviewSkill': 'src/skills/turn-review/TurnReviewSkill.ts',
    'index': 'src/index.ts',
    'skills': 'src/skills/index.ts',
    'components': 'src/components/index.ts',
    'containers': 'src/containers/index.ts',
    'extensions': 'src/extensions/index.ts',
    'hooks': 'src/hooks/index.ts',
    'operations': 'src/operations/index.ts',
    'testing': 'src/testing/index.ts',
    'translations': 'src/translations.ts',
    'AssistantEvents': 'src/types/AssistantEvents.ts',
    'AssistantOptions': 'src/types/AssistantOptions.ts',
    'AssistantPreset': 'src/types/AssistantPreset.ts',
    'AssistantService': 'src/types/AssistantService.ts',
    'AssistantSurface': 'src/types/AssistantSurface.ts',
    'Settings': 'src/types/Settings.ts',
    'Assistant': 'src/types/Assistant.ts',
    'AssistantOperation': 'src/types/AssistantOperation.ts',
    'AssistantCapabilities': 'src/types/AssistantCapabilities.ts',
    'Ollama': 'src/types/Ollama.ts',
    'types': 'src/types/index.ts',
  },
  jsx: 'react',
  // Clears the stories' own waits (two scripted turns at up to 15s each), so a slow run fails on the wait that names
  // what is missing rather than on the default 15s test timeout.
  test: { node: true, storybook: { timeout: 60_000 }, workerd: true },
});
