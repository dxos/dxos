#!/usr/bin/env node

//
// Copyright 2026 DXOS.org
//

/**
 *   pnpm qa status | runs | failing | flaky | test <id or words>   [--branch <name> | --all-branches] [--days <n>]
 *                                                                 [--kind <kind>] [--limit <n>] [--json]
 *   node packages/common/qa/bin/qa.ts push [--dry-run] [--bundle <dir> [--url <page>]]
 *
 * The first line reads from the QA service: see the `qa-results` skill. It exits 1 when it cannot answer.
 *
 * `push` sends the results of the tests that just ran to the QA service, at `DX_QA_URL` with `DX_QA_TOKEN`; with `--bundle`,
 * the demos of an autocue bundle instead. Never fails: it runs after the tests, whose outcome it only reports. On a
 * developer's machine, both variables can be in `.secrets/qa.env`, here or in the primary checkout.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs, parseEnv } from 'node:util';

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
    'json': { type: 'boolean', default: false },
  },
});

/** What the environment has, over what the secrets file has. */
const readCredentials = (): Record<string, string | undefined> => {
  // A new worktree has no secrets of its own, so the primary checkout's are read too.
  const primary = path.dirname(
    execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: WORKSPACE_ROOT,
      encoding: 'utf8',
    }).trim(),
  );
  const file = [WORKSPACE_ROOT, primary]
    .map((root) => path.join(root, '.secrets', 'qa.env'))
    .find((candidate) => existsSync(candidate));
  return { ...(file ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env };
};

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

  const { DX_QA_URL: url, DX_QA_TOKEN: token } = readCredentials();
  if (!url || !token) {
    notice(`${url ? 'DX_QA_TOKEN' : 'DX_QA_URL'} is not set; the results were not pushed.`);
    return;
  }
  await send(collected, { url, token, warn });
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
    credentials: readCredentials(),
    workspaceRoot: WORKSPACE_ROOT,
  });
}
