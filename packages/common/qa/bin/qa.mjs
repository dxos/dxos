#!/usr/bin/env node

//
// Copyright 2026 DXOS.org
//

/**
 *   node packages/common/qa/bin/qa.mjs push [--dry-run]
 *
 * Pushes the results of the tests that just ran to the QA service, at `DX_QA_URL` with `DX_QA_TOKEN`. Never fails: it
 * runs after the tests, whose outcome it only reports.
 *
 *   node packages/common/qa/bin/qa.mjs perfcue --events <score.events.ndjson> --out <name>.perfcue.json
 *
 * Writes a performance flow's result as the metrics file of an autocue bundle.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { fromScoreEvents } from '../src/node/convert.ts';
import { collect, markPushed, parseLines, send } from '../src/node/push.ts';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '../../../..');

const inActions = Boolean(process.env.GITHUB_ACTIONS);
const warn = (message) => console.log(inActions ? `::warning::qa: ${message}` : `qa: warning: ${message}`);
const notice = (message) => console.log(inActions ? `::notice::qa: ${message}` : `qa: ${message}`);

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    'dry-run': { type: 'boolean', default: false },
    'events': { type: 'string' },
    'out': { type: 'string' },
  },
});

const perfcue = ({ events, out }) => {
  if (!events || !out) {
    throw new Error('perfcue takes --events <file.ndjson> and --out <name>.perfcue.json');
  }
  const results = fromScoreEvents(parseLines(readFileSync(events, 'utf8')));
  if (results.length !== 1) {
    throw new Error(`${events} has ${results.length} flows; a take is of one`);
  }
  writeFileSync(out, `${JSON.stringify(results[0], null, 2)}\n`);
  console.log(`qa: wrote ${out}: ${results[0].stages?.length ?? 0} stages.`);
};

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

if (positionals[0] === 'perfcue') {
  perfcue(values);
} else if (positionals[0] !== 'push') {
  warn(`unknown command "${positionals[0] ?? ''}"; expected push or perfcue`);
} else {
  try {
    await push();
  } catch (error) {
    // Node's fetch says only "fetch failed"; its cause says why.
    const reason = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : '';
    warn(`the results were not pushed: ${error instanceof Error ? error.message : String(error)}${reason}`);
  }
}
