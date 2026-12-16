//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  jsx: 'react',
  // A scripted assistant story boots the whole plugin stack before its first turn, past the browser-mode default.
  test: { node: true, storybook: { timeout: 120_000 } },
});
