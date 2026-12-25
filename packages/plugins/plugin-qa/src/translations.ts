//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { TestCase, TestPlan, TestRun } from '#types';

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
        'axis.label': 'Columns',
        'axis.runs.label': 'Runs',
        'axis.metrics.label': 'Metrics',
        'axis.score.label': 'Score',
        'measure.label': 'Show',
        'measure.status.label': 'Status',
        'measure.score.label': 'Score',
        'measure.durationMs.label': 'Duration',
        'kind.label': 'Kind',
        'kind.any.label': 'All tests',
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
      },
    },
  },
] as const satisfies Theme.Resource[];
