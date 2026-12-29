//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'ns/Surface': 'src/Surface.ts',
    'ns/SharedPackages': 'src/SharedPackages.ts',
    'ns/PluginManagerProvider': 'src/PluginManagerProvider.ts',
    'ns/Hooks': 'src/Hooks.ts',
    'ns/Cli': 'src/Cli.ts',
    'ns/App': 'src/App.ts',
    'ns/Devtools': 'src/Devtools.ts',
    'ns/Translations': 'src/Translations.ts',
    'App': 'src/ui/components/App/index.ts',
    'Hooks': 'src/ui/hooks/index.ts',
    'PluginManagerProvider': 'src/ui/components/PluginManager/index.ts',
    'Surface': 'src/ui/components/Surface/index.ts',
    'vite-plugin': 'src/vite-plugin/index.ts',
    // Split out of `vite-plugin` so a runtime host can read the shared-package list without
    // pulling in Vite itself — the CLI registers the same set in bun's module registry.
    'vite-plugin/packages': 'src/vite-plugin/packages.ts',
    // Split out so the compiled CLI loads `dx.config.ts` without bundling Vite, esbuild or the composer plugin.
    'vite-plugin/config': 'src/vite-plugin/config.ts',
    'index': 'src/index.ts',
    'core/activation-event': 'src/core/activation-event.ts',
    'common/activation-events': 'src/common/activation-events.ts',
    'common/capabilities': 'src/common/capabilities.ts',
    'core/capability': 'src/core/capability.ts',
    'core/module-import': 'src/core/module-import.ts',
    'core/plugin': 'src/core/plugin.ts',
    'core/environment/browser': 'src/core/environment/browser.ts',
    'core/environment/node': 'src/core/environment/node.ts',
    'core/environment/tauri': 'src/core/environment/tauri.ts',
    'plugin-process-manager/host-machine/node': 'src/plugin-process-manager/host-machine/node.ts',
    'plugin-process-manager/host-machine/none': 'src/plugin-process-manager/host-machine/none.ts',
    'plugin-process-manager/host-machine/tauri': 'src/plugin-process-manager/host-machine/tauri.ts',
    'core/environment/workerd': 'src/core/environment/workerd.ts',
    'core/plugin-manager': 'src/core/plugin-manager/index.ts',
    'core/url-loader': 'src/core/url-loader.ts',
    'config': 'src/config/index.ts',
    'cli': 'src/cli/index.ts',
    'testing': 'src/testing/index.ts',
    'testing/react': 'src/testing/react.tsx',
    'worker/PluginWorker': 'src/worker/PluginWorker.ts',
    'worker/WorkerCapabilities': 'src/worker/WorkerCapabilities.ts',
    'worker/WorkerEvents': 'src/worker/WorkerEvents.ts',
    'core/capability-manager': 'src/core/capability-manager.ts',
    'plugin-process-manager/ProcessManagerPlugin': 'src/plugin-process-manager/ProcessManagerPlugin.ts',
    'plugin-process-manager/history/history-tracker': 'src/plugin-process-manager/history/history-tracker.ts',
    'core/plugin-asset-cache': 'src/core/plugin-asset-cache.ts',
    'core/plugin-manifest': 'src/core/plugin-manifest.ts',
    'core/registry': 'src/core/registry.ts',
    'common/Role': 'src/common/Role.ts',
    'plugin-process-manager/history/undo-mapping': 'src/plugin-process-manager/history/undo-mapping.ts',
    'plugin-process-manager/history/undo-registry': 'src/plugin-process-manager/history/undo-registry.ts',
  },
  jsx: 'react',
  test: {
    node: { environment: 'jsdom' },
    // Only suites that need a real Worker; the rest are jsdom-safe and stay in the node project.
    browser: {
      browsers: ['chromium'],
      include: ['**/src/**/*.browser.test.ts'],
    },
    storybook: true,
  },
});
