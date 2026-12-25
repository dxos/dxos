//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import { translations as boardTranslations } from '@dxos/react-ui-board/translations';
import type * as Theme from '@dxos/react-ui/Theme';

import { TestCase, TestPlan, TestRun } from '#types';

import { demosTranslations } from './components/Demos/translations.ts';
import { overviewTranslations } from './components/Overview/translations.ts';
import { resultsTranslations } from './components/Results/translations.ts';
import { resultsTableTranslations } from './components/ResultsTable/translations.ts';
import { runChartTranslations } from './components/RunChart/translations.ts';
import { testDetailTranslations } from './components/TestDetail/translations.ts';
import { QaNamespace } from './namespace.ts';

export const translations = [
  ...boardTranslations,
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
        'nav-tree-group-development.label': 'Development',
        'dashboard.overview.label': 'Testing',
        'dashboard.tests.label': 'Tests',
        'dashboard.flows.label': 'Flows',
        'dashboard.demos.label': 'Demos',
        'dashboard.updated.label': 'Updated',
        'dashboard.stale.label': 'Could not refresh, updated',
        'dashboard.just-now.label': 'just now',
        'dashboard.refresh.label': 'Refresh',
        'dashboard.loading.label': 'Loading test results',
        'dashboard.error.title': 'Could not read the test results',
        'dashboard.retry.label': 'Retry',
        'dashboard.empty.message': 'No results have been pushed yet.',
        'dashboard.not-connected.message': 'Connect the QA service to see test results.',
        'axis.label': 'Columns',
        'axis.runs.label': 'Runs',
        'axis.metrics.label': 'Metrics',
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
        'kind.demo.label': 'Demo',
        'only-troubled.label': 'Failing or flaky',
        'status.passed.label': 'Passed',
        'status.failed.label': 'Failed',
        'status.flaky.label': 'Flaky',
        'status.skipped.label': 'Skipped',
        ...demosTranslations,
        ...overviewTranslations,
        ...resultsTranslations,
        ...runChartTranslations,
        ...resultsTableTranslations,
        ...testDetailTranslations,
      },
    },
  },
] as const satisfies Theme.Resource[];
