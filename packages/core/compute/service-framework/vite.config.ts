//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'bin/dx-service': 'src/bin/dx-service.ts',
    'index': 'src/index.ts',
    'Service': 'src/Service.ts',
    'ServiceAdapter': 'src/ServiceAdapter.ts',
    'ServiceBuild': 'src/ServiceBuild.ts',
    'ServiceClient': 'src/ServiceClient.ts',
    'ServiceHttp': 'src/ServiceHttp.ts',
    'ServiceLocal': 'src/ServiceLocal.ts',
    'ServiceManifest': 'src/ServiceManifest.ts',
    'ServicePublish': 'src/ServicePublish.ts',
    'ServiceSimulator': 'src/ServiceSimulator.ts',
  },
  // The simulator and the build run in Node and drive a local workerd.
  test: { node: true },
});
