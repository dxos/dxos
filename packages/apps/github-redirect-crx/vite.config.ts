//
// Copyright 2026 DXOS.org
//

import { crx } from '@crxjs/vite-plugin';
import { defineConfig } from 'vite';

// @ts-ignore
import packageJson from './package.json';

export default defineConfig({
  build: {
    outDir: 'out/github-redirect-crx',
    emptyOutDir: true,
  },
  plugins: [
    crx({
      manifest: {
        manifest_version: 3,
        name: 'GitHub pull requests in Composer',
        short_name: 'PRs in Composer',
        description: packageJson.description,
        version: packageJson.version,
        icons: { '48': 'assets/icon-48.png', '128': 'assets/icon-128.png' },
        action: { default_icon: 'assets/icon-48.png', default_popup: 'popup.html' },
        permissions: ['declarativeNetRequestWithHostAccess', 'storage'],
        host_permissions: ['https://github.com/*'],
        background: { service_worker: 'src/background.ts', type: 'module' },
        content_scripts: [{ matches: ['https://github.com/*'], run_at: 'document_start', js: ['src/content.ts'] }],
      },
    }),
  ],
});
