//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'ns/AgentDemo': 'src/AgentDemo.ts',
    'ns/Mandelbrot': 'src/Mandelbrot.ts',
    'index': 'src/index.ts',
  },
  test: { node: true, workerd: true },
});
