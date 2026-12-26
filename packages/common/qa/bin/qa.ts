#!/usr/bin/env node

//
// Copyright 2026 DXOS.org
//

/**
 *   pnpm qa status | runs | failing | flaky | test <id or words>   [--branch <name> | --all-branches] [--days <n>]
 *                                                                 [--kind <kind>] [--limit <n>] [--json]
 *   pnpm qa login [--stdin] [--url <address>]
 *   node packages/common/qa/bin/qa.ts push [--dry-run] [--bundle <dir> [--url <page>]]
 *
 * The first line reads from the QA service: see the `qa-results` skill. It exits 1 when it cannot answer.
 *
 * `push` sends the results of the tests that just ran to the QA service, at `DX_QA_URL` with `DX_QA_TOKEN`; with `--bundle`,
 * the demos of an autocue bundle instead. Never fails: it runs after the tests, whose outcome it only reports.
 *
 * `login` reads the token from 1Password, or from stdin, once and keeps it in `~/.config/dxos/qa.env` for every checkout.
 * The environment, and `.secrets/qa.env` here or in the primary checkout, go before it.
 */

import path from 'node:path';
import { parseArgs } from 'node:util';

import { readCredentials } from '../src/node/credentials.ts';
import { collect, collectBundle, markPushed, send } from '../src/node/push.ts';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '../../../..');

const inActions = Boolean(process.env.GITHUB_ACTIONS);
const warn = (message: string) => console.log(inActions ? `::warning::qa: ${message}` : `qa: warning: ${message}`);
const notice = (message: string) => console.log(inActions ? `::notice::qa: ${message}` : `qa: ${message}`);

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    'dry-run': { type: 'boolean', default: false },
    'bundle': { type: 'string' },
    'url': { type: 'string' },
    'branch': { type: 'string', default: 'main' },
    'all-branches': { type: 'boolean', default: false },
    'days': { type: 'string', default: '30' },
    'kind': { type: 'string' },
    'limit': { type: 'string' },
    'stdin': { type: 'boolean', default: false },
    'json': { type: 'boolean', default: false },
  },
});

const findCredentials = () => readCredentials({ workspaceRoot: WORKSPACE_ROOT, env: process.env });

const push = async () => {
  const { bundle, url: page } = values;
  const collected = bundle
    ? collectBundle({ root: path.resolve(bundle), url: page, workspaceRoot: WORKSPACE_ROOT, env: process.env })
    : collect({ workspaceRoot: WORKSPACE_ROOT, env: process.env, warn });
  if (!collected) {
    notice(bundle ? 'the bundle has no demo; nothing to push.' : 'no results under test-results; nothing to push.');
    return;
  }
  const { report, files } = collected;
  const counts = Map.groupBy(report.tests, ({ status }) => status);
  const summary = [...counts].map(([status, tests]) => `${tests.length} ${status}`).join(', ');
  console.log(`qa: run ${report.run.id}: ${report.tests.length} tests (${summary}), ${files.length} files.`);
  if (values['dry-run']) {
    return;
  }

  const credentials = findCredentials();
  if (!credentials) {
    notice(`there is no token; the results were not pushed.${inActions ? '' : ' Run `pnpm qa login` once.'}`);
    return;
  }
  await send(collected, { ...credentials, warn });
  if (!bundle) {
    markPushed(WORKSPACE_ROOT);
  }
  console.log('qa: pushed.');
};

const [command, ...rest] = positionals;

if (command === 'push') {
  try {
    await push();
  } catch (error) {
    // Node's fetch says only "fetch failed"; its cause says why.
    const reason = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : '';
    warn(`the results were not pushed: ${error instanceof Error ? error.message : String(error)}${reason}`);
  }
} else if (command === 'login') {
  const { login } = await import('../src/node/login.ts');
  process.exitCode = await login({ url: values.url, stdin: values.stdin });
} else {
  // Loaded only here: a push runs where no package was built or installed.
  const { read } = await import('../src/node/read-command.ts');
  process.exitCode = await read({
    command,
    words: rest,
    branch: values['all-branches'] ? undefined : values.branch,
    days: Number(values.days),
    kind: values.kind,
    limit: values.limit === undefined ? undefined : Number(values.limit),
    json: values.json,
    credentials: findCredentials(),
    workspaceRoot: WORKSPACE_ROOT,
  });
}
