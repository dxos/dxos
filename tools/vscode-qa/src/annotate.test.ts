//
// Copyright 2026 DXOS.org
//

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import { type TestTotals, toRows, totalTests } from '@dxos/qa';
import { seedReports } from '@dxos/qa/testing';

import { type Annotation, annotateFlows, annotateTests } from './annotate.ts';
import { indexTotals } from './summary.ts';

const load = (tests: TestTotals[], truncated = false) => ({
  totals: { tests, since: '2026-11-24T02:00:00.000Z', readAt: '2026-12-24T03:00:00.000Z', truncated },
  index: indexTotals(tests),
});
const seeded = totalTests(seedReports().flatMap(toRows));
const context = { days: 30, branch: '', readAt: '', now: Date.parse('2026-12-24T03:00:00.000Z') };
const show = (annotations: Annotation[]) => annotations.map(({ line, lens }) => [line, lens(context)]);

describe('annotations', () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'vscode-qa-'));
    for (const [directory, name] of [
      ['packages/echo-client', '@dxos/echo-client'],
      ['packages/apps/composer-app', '@dxos/composer-app'],
      ['packages/other', '@dxos/other'],
    ]) {
      await mkdir(path.join(root, directory, 'src/playwright'), { recursive: true });
      await writeFile(path.join(root, directory, 'package.json'), JSON.stringify({ name }));
    }
    await mkdir(path.join(root, '.git'));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  const annotate = (file: string, titles: string[], loaded = load(seeded)) =>
    annotateTests({ file: path.join(root, file), tests: [{ line: 4, titles }], story: false }, loaded).then(show);

  test('a test is found by its package, and one with no result says so', async ({ expect }) => {
    const file = 'packages/echo-client/src/moved.test.ts';
    expect(await annotate(file, ['Replication', 'resumes from a stored cursor'])).toEqual([
      [4, expect.stringContaining('30 runs · 83% passed')],
    ]);
    expect(await annotate(file, ['no', 'such test'])).toEqual([[4, expect.stringContaining('not run')]]);
  });

  test('nothing is said where the absence of a result proves nothing', async ({ expect }) => {
    expect(await annotate('packages/other/src/a.test.ts', ['a'])).toEqual([]);
    const cut = load(seeded, true);
    expect(await annotate('packages/echo-client/src/a.test.ts', ['no', 'such test'], cut)).toEqual([]);
    // The driver of a performance flow has its result under the name of the flow.
    expect(await annotate('packages/apps/composer-app/src/playwright/perf-projects.spec.ts', ['projects'])).toEqual([]);
  });

  test('every flow of a spec has a line, and an example in a language definition has none', async ({ expect }) => {
    const spec = (id: string) =>
      [
        '---',
        `id: ${id}`,
        '---',
        '',
        '```mdl',
        'test QA-3: Reply',
        '  automated:',
        '    - echo-client:replication.test.ts#Replication › resumes from a stored cursor',
        '',
        'test QA-4: By hand',
        '```',
      ].join('\n');
    const file = path.join(root, 'packages/other/PLUGIN.mdl');
    expect(show(await annotateFlows({ file, text: spec('org.dxos.plugin.inbox') }, load(seeded)))).toEqual([
      [5, expect.stringMatching(/failing 60 runs .* · 2 tests$/)],
      [9, '$(circle-slash) no test automates it'],
    ]);
    expect(await annotateFlows({ file, text: spec('org.dxos.spec.qa') }, load(seeded))).toEqual([]);
  });
});
