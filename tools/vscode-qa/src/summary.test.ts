//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type TestTotals, toRows, totalTests } from '@dxos/qa';
import { seedDemo, seedReports } from '@dxos/qa/testing';

import { flowHover, flowLens, formatRate, testHover, testLens } from './format.ts';
import { indexTotals, resultsOfFlow, resultsOfTest, summarize } from './summary.ts';

const reports = seedReports();
const index = indexTotals(totalTests([...reports, seedDemo(reports)].flatMap(toRows)));
const now = Date.parse('2026-12-24T05:00:00.000Z');
const context = { days: 30, branch: '', readAt: '2026-12-24T04:58:00.000Z', now };

const lensOf = (packageName: string, titles: string[], story = false) =>
  testLens(summarize(resultsOfTest(index, { packageName, titles, story })), 30, now);

const total = (overrides: Partial<TestTotals>): TestTotals => ({
  testId: 'a',
  path: ['pkg', 'a'],
  kind: 'unit',
  counts: { passed: 10, failed: 0, flaky: 0, skipped: 0 },
  durationMs: 10,
  last: { status: 'passed', startedAt: '2026-12-24T02:00:00.000Z' },
  ...overrides,
});

describe('a test', () => {
  test('the line says how it did, and what is wrong comes first', ({ expect }) => {
    expect(lensOf('@dxos/echo-client', ['Replication', 'resumes from a stored cursor'])).toMatch(
      /^\$\(pass\) 30 runs · 83% passed · not flaky · last passed 3 h ago · 6\d\d ms$/,
    );
    expect(lensOf('@dxos/echo-client', ['Replication', 'syncs two peers after a partition'])).toMatch(
      /^\$\(warning\) 30 runs · 100% passed · flaky \d+% · last \w+ 3 h ago · 1\.\d s$/,
    );
    expect(lensOf('@dxos/composer-e2e', ['Inbox', 'sends a reply'])).toMatch(
      /^\$\(error\) failing 30 runs · 87% passed · not flaky · last failed 3 h ago/,
    );
    expect(lensOf('@dxos/echo-client', ['Index', 'rebuilds after a schema change'])).toBe(
      '$(debug-step-over) skipped in all 30 runs · last 3 h ago',
    );
    expect(lensOf('@dxos/echo-client', ['Replication', 'of no such name'])).toBe(
      '$(circle-slash) not run in the last 30 days',
    );
  });

  test('the browsers it ran in are added up, and each has its own line in the hover', ({ expect }) => {
    const query = { packageName: '@dxos/composer-e2e', titles: ['Basic', 'creates a space'], story: false };
    const results = resultsOfTest(index, query);
    expect(results.map(({ variant }) => variant).sort()).toEqual(['chromium', 'webkit']);
    expect(summarize(results)?.runs).toBe(60);
    expect(testHover(results, context)).toMatch(/\| chromium \| 30 \|[\s\S]*\| webkit \| 30 \|/);
  });

  test('a story and a test of one name are told apart', ({ expect }) => {
    expect(lensOf('@dxos/react-ui', ['Button', 'Primary'], true)).toContain('30 runs');
    expect(lensOf('@dxos/react-ui', ['Button', 'Primary'], false)).toContain('not run');
  });

  test('one browser that fails makes the test failing, and one that skips it says nothing', ({ expect }) => {
    const failed = total({
      variant: 'webkit',
      counts: { passed: 9, failed: 1, flaky: 0, skipped: 0 },
      last: { status: 'failed', startedAt: '2026-12-24T01:00:00.000Z' },
    });
    expect(summarize([total({}), failed])).toMatchObject({ state: 'failing', runs: 20, successRate: 0.95 });
    const skipped = total({
      counts: { passed: 0, failed: 0, flaky: 0, skipped: 10 },
      last: { status: 'skipped', startedAt: '2026-12-24T03:00:00.000Z' },
    });
    const { durationMs: _, ...untimed } = skipped;
    expect(summarize([total({}), untimed])).toMatchObject({ state: 'passing', durationMs: 10 });
  });

  test('an error cannot leave its block in the hover', ({ expect }) => {
    const error = 'expected ```js\n[click](command:evil)\n```';
    const hover = testHover([total({ last: { status: 'failed', startedAt: context.readAt, error } })], context);
    expect(hover).toContain(`\`\`\`\`text\n${error}\n\`\`\`\``);
  });
});

describe('a flow', () => {
  const NAMED = 'org.dxos.plugin.inbox#QA-3';
  const LISTED = [
    'composer-e2e:basic.spec.ts#Basic › creates a space',
    'composer-e2e:basic.spec.ts#Basic › is not there',
  ];

  test('has the results of the tests it lists and of those that name it', ({ expect }) => {
    const both = resultsOfFlow(index, NAMED, LISTED);
    expect(both.tests.map(({ path, variant }) => `${path.at(-1)} ${variant}`).sort()).toEqual([
      'creates a space chromium',
      'creates a space webkit',
      'sends a reply webkit',
    ]);
    expect(flowLens(both, 30, now)).toMatch(/^\$\(error\) failing 90 runs .* · 3 tests · 1 more did not run$/);
    expect(flowHover(both, context)).toContain('is not there');
  });

  test('says when nothing automates it, when its tests did not run, and that a demo is no result', ({ expect }) => {
    expect(flowLens(resultsOfFlow(index, 'org.dxos.none#QA-1', []), 30, now)).toBe(
      '$(circle-slash) no test automates it',
    );
    expect(flowLens(resultsOfFlow(index, 'org.dxos.none#QA-1', LISTED.slice(1)), 30, now)).toBe(
      '$(circle-slash) automated by 1 test, not run in the last 30 days',
    );
    const demo = resultsOfFlow(index, 'org.dxos.plugin.qa#QA-1', []);
    expect(demo.tests).toEqual([]);
    expect(flowLens(demo, 30, now + 24 * 3600_000)).toBe(
      '$(circle-slash) no test automates it · demo recorded 18 h ago',
    );
    expect(flowHover(demo, context)).toContain('Work through a test plan');
  });
});

describe('formatRate', () => {
  test('is 100% or 0% only when that is so', ({ expect }) => {
    expect([1, 0.9999, 0.995, 0.5, 0.001, 0].map(formatRate)).toEqual(['100%', '99.9%', '99.5%', '50%', '<1%', '0%']);
  });
});
