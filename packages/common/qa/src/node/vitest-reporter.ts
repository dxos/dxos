//
// Copyright 2026 DXOS.org
//

// Loaded by `vite.base.config.ts` before anything is built, so it imports no package at run time.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Reporter, TestCase, TestModule } from 'vitest/node';

import type { TestKind, TestResult, TestStatus } from '../report.ts';
import { binaryScore, cleanError } from './convert.ts';

export type QaReporterOptions = {
  workspaceRoot: string;
  packageName: string;
  /** The package's directory name, which moon projects and result folders are named by. */
  project: string;
  /** The Vitest project type of this process: `node`, `browser`, `storybook` or `workerd`. */
  projectType?: string;
};

/** By the test's own project, since one process can run several; its name is e.g. `storybook (chromium)`. */
const kindOf = ({ project }: TestCase): TestKind =>
  project.name.startsWith('storybook') ? 'storybook' : project.name.startsWith('browser') ? 'browser' : 'unit';

const pathOf = (test: TestCase): string[] => {
  const names = [test.name];
  let parent = test.parent;
  while (parent.type === 'suite') {
    names.unshift(parent.name);
    parent = parent.parent;
  }
  // A story is named by its export alone, so `Default` of two components would be one test.
  return kindOf(test) === 'storybook'
    ? [path.basename(test.module.moduleId.split('?')[0]).split('.')[0], ...names]
    : names;
};

const statusOf = (test: TestCase): TestStatus => {
  switch (test.result().state) {
    case 'passed':
      return test.diagnostic()?.flaky ? 'flaky' : 'passed';
    case 'failed':
      return 'failed';
    default:
      return 'skipped';
  }
};

const toResult = (test: TestCase, { workspaceRoot, packageName }: QaReporterOptions): TestResult => {
  const status = statusOf(test);
  const diagnostic = test.diagnostic();
  const message = test.result().errors?.at(0)?.message;
  // The node project is the only one of its kind; a browser or workerd project is what the test was repeated over.
  const variant = test.project.name && test.project.name !== 'node' ? test.project.name : undefined;
  return {
    path: [packageName, ...pathOf(test)],
    ...(variant ? { variant } : {}),
    kind: kindOf(test),
    file: path.relative(workspaceRoot, test.module.moduleId.split('?')[0]),
    status,
    ...(diagnostic ? { startedAt: new Date(diagnostic.startTime).toISOString() } : {}),
    durationMs: diagnostic?.duration ?? 0,
    score: binaryScore(status),
    metrics: diagnostic?.heap === undefined ? {} : { heapBytes: { value: diagnostic.heap, unit: 'bytes' } },
    ...(diagnostic && diagnostic.retryCount > 0 ? { attempts: diagnostic.retryCount + 1 } : {}),
    ...(status === 'failed' && message ? { error: { message: cleanError(message) } } : {}),
  };
};

/** Writes the run's results to `test-results/qa-reports/`, where `qa push` finds them. */
export const createQaReporter = (options: QaReporterOptions): Reporter => ({
  onTestRunEnd(modules: ReadonlyArray<TestModule>) {
    const tests = modules.flatMap((module) => [...module.children.allTests()].map((test) => toResult(test, options)));
    if (tests.length === 0) {
      return;
    }
    try {
      const directory = path.join(options.workspaceRoot, 'test-results', 'qa-reports');
      mkdirSync(directory, { recursive: true });
      const name = [options.project, options.projectType].filter(Boolean).join('.');
      writeFileSync(path.join(directory, `${name}.json`), JSON.stringify({ tests }));
    } catch (error) {
      // Recording a run must not change its outcome.
      console.warn(`qa: could not write results: ${error instanceof Error ? error.message : String(error)}`);
    }
  },
});
