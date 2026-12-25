//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { TestCase, TestPlan, TestRun } from '#types';

import { resultsGridTranslations } from './components/ResultsGrid/translations.ts';
import { resultsTrendsTranslations } from './components/ResultsTrends/translations.ts';
import { resultsWallTranslations } from './components/ResultsWall/translations.ts';
import { testDetailTranslations } from './components/TestDetail/translations.ts';
import { QaNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(TestPlan.TestPlan)]: {
        'typename.label': 'Test plan',
        'typename.label_zero': 'Test plans',
        'typename.label_one': 'Test plan',
        'typename.label_other': 'Test plans',
        'object-name.placeholder': 'New test plan',
        'add-object.label': 'Add test plan',
        'rename-object.label': 'Rename test plan',
        'delete-object.label': 'Delete test plan',
      },
      [Type.getTypename(TestCase.TestCase)]: {
        'typename.label': 'Test case',
        'typename.label_other': 'Test cases',
      },
      [Type.getTypename(TestRun.TestRun)]: {
        'typename.label': 'Test run',
        'typename.label_other': 'Test runs',
      },
      [QaNamespace.key]: {
        'plugin.name': 'QA',
        'cases.label': 'Cases',
        'runs.label': 'Runs',
        'no-cases.message': 'No cases yet.',
        'no-runs.message': 'No runs yet.',
        'unreported.label': 'unreported',
        'dashboard.triage.label': 'Test results',
        'dashboard.grid.label': 'All tests',
        'dashboard.trends.label': 'Trends',
        'dashboard.loading.label': 'Loading test results',
        'dashboard.error.title': 'Could not read the test results',
        'dashboard.retry.label': 'Retry',
        'dashboard.empty.message': 'No results have been pushed yet.',
        'dashboard.not-connected.message': 'Connect the QA service to see test results.',
        'axis.label': 'Columns',
        'axis.runs.label': 'By run',
        'axis.metrics.label': 'By metric',
        'axis.score.label': 'Score only',
        'charts.label': 'Charts',
        'charts.runs.label': 'By part',
        'charts.metrics.label': 'By metric',
        'charts.score.label': 'Score only',
        'node.package.label': 'Package',
        'node.suite.label': 'Suite',
        'node.stage.label': 'Stage',
        'suspects.list.label': 'Commits',
        'suspects.one-of.label': 'Began with one of {{count}} commits',
        'suspects.same.label': 'Not a commit: the run before tested the same one',
        'suspects.uncommitted.label': 'Uncommitted changes were tested',
        'suspects.no-earlier.label': 'Since the first run shown',
        'suspects.unknown.label': 'The commits before it are not known',
        'measure.label': 'Show',
        'measure.status.label': 'Status',
        'measure.score.label': 'Score',
        'measure.durationMs.label': 'Duration',
        'kind.label': 'Kind',
        'kind.any.label': 'All kinds',
        'kind.unit.label': 'Unit',
        'kind.browser.label': 'Browser',
        'kind.storybook.label': 'Storybook',
        'kind.e2e.label': 'End to end',
        'kind.perf.label': 'Performance',
        'only-troubled.label': 'Failing or flaky',
        'status.passed.label': 'Passed',
        'status.failed.label': 'Failed',
        'status.flaky.label': 'Flaky',
        'status.skipped.label': 'Skipped',
        ...resultsGridTranslations,
        ...resultsTrendsTranslations,
        ...resultsWallTranslations,
        ...testDetailTranslations,
      },
    },
  },
] as const satisfies Theme.Resource[];
