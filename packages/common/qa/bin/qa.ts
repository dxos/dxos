#!/usr/bin/env node

//
// Copyright 2026 DXOS.org
//

/**
 *   node packages/common/qa/bin/qa.ts push [--dry-run]
 *
 * Pushes the results of the tests that just ran to the QA service, at `DX_QA_URL` with `DX_QA_TOKEN`. Never fails: it
 * runs after the tests, whose outcome it only reports.
 */

import path from 'node:path';
import { parseArgs } from 'node:util';

import { collect, markPushed, send } from '../src/node/push.ts';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '../../../..');

const inActions = Boolean(process.env.GITHUB_ACTIONS);
const warn = (message: string) => console.log(inActions ? `::warning::qa: ${message}` : `qa: warning: ${message}`);
const notice = (message: string) => console.log(inActions ? `::notice::qa: ${message}` : `qa: ${message}`);

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    'dry-run': { type: 'boolean', default: false },
  },
});

const push = async () => {
  const collected = collect({ workspaceRoot: WORKSPACE_ROOT, env: process.env, warn });
  if (!collected) {
    notice('no results under test-results; nothing to push.');
    return;
  }
  const { report, files } = collected;
  const counts = Map.groupBy(report.tests, ({ status }) => status);
  const summary = [...counts].map(([status, tests]) => `${tests.length} ${status}`).join(', ');
  console.log(`qa: run ${report.run.id}: ${report.tests.length} tests (${summary}), ${files.length} files.`);
  if (values['dry-run']) {
    return;
  }

  const { DX_QA_URL: url, DX_QA_TOKEN: token } = process.env;
  if (!url || !token) {
    notice(`${url ? 'DX_QA_TOKEN' : 'DX_QA_URL'} is not set; the results were not pushed.`);
    return;
  }
  await send(collected, { url, token, warn });
  markPushed(WORKSPACE_ROOT);
  console.log('qa: pushed.');
};

if (positionals[0] !== 'push') {
  warn(`unknown command "${positionals[0] ?? ''}"; expected push`);
} else {
  try {
    await push();
  } catch (error) {
    // Node's fetch says only "fetch failed"; its cause says why.
    const reason = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : '';
    warn(`the results were not pushed: ${error instanceof Error ? error.message : String(error)}${reason}`);
  }
}
