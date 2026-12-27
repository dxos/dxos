//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'ns/Overlays': 'src/Overlays.ts',
    'ns/Hooks': 'src/Hooks.ts',
    'ns/Companion': 'src/Companion.ts',
    'ns/Pane': 'src/Pane.ts',
    'index': 'src/index.ts',
    'components': 'src/components/index.ts',
    'containers': 'src/containers/index.ts',
    'hooks': 'src/hooks/index.ts',
    'operations': 'src/operations/index.ts',
    'overlays': 'src/containers/Overlays/index.ts',
    'testing': 'src/testing/index.ts',
    'translations': 'src/translations.ts',
    'DeckSurface': 'src/types/DeckSurface.ts',
    'DeckSchema': 'src/types/DeckSchema.ts',
    'DeckCapabilities': 'src/types/DeckCapabilities.ts',
    'DeckOperation': 'src/types/DeckOperation.ts',
    'Settings': 'src/types/Settings.ts',
    'CompanionViewState': 'src/types/CompanionViewState.ts',
    'types': 'src/types/index.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true },
});
