//
// Copyright 2026 DXOS.org
//

// A Vite config that wraps the app's own, for an app served by a runner. See ../SKILL.md.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { COMMIT_META, COMMIT_PATH } from './pinned-client.mjs';

/** Served by the plugin, since the app's `server.fs.allow` may not reach this folder. */
const CLIENT_PATH = '/@app-runner/client.mjs';

/** Tells an open page which commit is served, so that it reloads for a bump and not for a dropped connection. */
export const pinnedPage = (commit) => ({
  name: 'app-runner:pinned-page',
  apply: 'serve',
  configureServer: ({ middlewares }) => {
    middlewares.use(COMMIT_PATH, (_request, response) => {
      response.setHeader('Cache-Control', 'no-store');
      response.end(commit);
    });
  },
  resolveId: (id) => (id === CLIENT_PATH ? id : undefined),
  load: (id) =>
    id === CLIENT_PATH ? readFileSync(path.join(import.meta.dirname, 'pinned-client.mjs'), 'utf8') : undefined,
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { name: COMMIT_META, content: commit }, injectTo: 'head-prepend' },
    { tag: 'script', attrs: { type: 'module', src: CLIENT_PATH }, injectTo: 'head-prepend' },
  ],
});

export default async (env) => {
  // The app's own Vite, since this file is outside the app's package.
  const vite = createRequire(path.join(process.cwd(), 'package.json')).resolve('vite');
  const { loadConfigFromFile, mergeConfig } = await import(pathToFileURL(vite).href);
  const app = await loadConfigFromFile(env, undefined, process.cwd(), undefined, undefined, 'native');
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  return mergeConfig(app?.config ?? {}, { plugins: [pinnedPage(commit)] });
};
