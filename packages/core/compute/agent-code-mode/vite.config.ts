//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    testing: 'src/testing/index.ts',
    // Its own output because a worker is started from a real file: the bundle that contains this
    // module cannot also be the module the worker loads.
    WorkerSandboxEntry: 'src/WorkerSandboxEntry.ts',
    WorkerSandboxBrowserWorker: 'src/WorkerSandboxBrowserWorker.ts',
    WorkerSandboxBrowserEntry: 'src/WorkerSandboxBrowserEntry.ts',
    // What a deployment bundles for workerd and hands `WorkerSandboxWorkerd.spawn` as its runtime.
    WorkerSandboxWorkerdEntry: 'src/WorkerSandboxWorkerdEntry.ts',
  },
  test: {
    node: true,
    // The Web Worker path Composer runs; the rest of the suite is node or workerd only.
    browser: {
      browsers: ['chromium'],
      include: ['**/src/**/*.browser.test.ts'],
      // Pulled in by the worker entry, so vite only discovers them once the worker boots.
      optimizeDeps: ['@effect/platform-browser/BrowserWorker', 'effect/Data', 'effect/rpc/RpcClient'],
    },
    workerd: {
      // Dynamic isolate loading is what `WorkerdSandbox` is built on, and the binding exists only
      // where it is declared.
      compatibilityFlags: ['nodejs_compat', 'experimental'],
      miniflare: { workerLoaders: { LOADER: {} } },
    },
  },
});
