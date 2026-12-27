//
// Copyright 2026 DXOS.org
//

export const resultsTableTranslations = {
  'table.label': 'Test results',
  'table.tests.label_one': '{{count}} test',
  'table.tests.label_other': '{{count}} tests',
  'table.runs.label_one': '{{count}} run',
  'table.runs.label_other': '{{count}} runs',
  'table.current.description': 'In the latest run, and the last 5 runs against those before',
  'table.no-metrics.message': 'None of these tests reports metrics of its own; performance tests do, under Tests',
  'table.focus.label': 'Show only {{name}}',
  'table.trend.better.label': 'Better',
  'table.trend.worse.label': 'Worse',
  'table.trend.flat.label': 'Steady',
  'table.combined-sum.label': 'over its stages',
  'table.combined-max.label': 'in its worst stage',
  'table.combined-mean.label': 'on average over its stages',
  'table.usually.label': 'usually {{value}}',
  'table.expand-all.label': 'Expand all',
  'table.collapse-all.label': 'Collapse all',
  'table.failed-inside.label_one': '{{count}} test failed',
  'table.failed-inside.label_other': '{{count}} tests failed',
  'table.flaky-inside.label_one': '{{count}} test was flaky',
  'table.flaky-inside.label_other': '{{count}} tests were flaky',
  'table.not-run.label': 'Did not run',
  'table.legend.worse.label': 'Against the row’s median: worse',
  'table.legend.better.label': 'better',
  'table.legend.blank.label': 'Blank: did not run',
  'table.truncated.message': 'Some rows were left out',
  'table.empty.message': 'No tests match these filters.',
} as const;
