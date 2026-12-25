//
// Copyright 2026 DXOS.org
//

export const resultsTableTranslations = {
  'table.label': 'Test results',
  'table.tests.label_one': '{{count}} test',
  'table.tests.label_other': '{{count}} tests',
  'table.runs.label_one': '{{count}} run',
  'table.runs.label_other': '{{count}} runs',
  'table.trend.label': '{{measure}} trend',
  'table.trend.description': 'The last 5 runs against those before',
  'table.trend.better.label': 'Better',
  'table.trend.worse.label': 'Worse',
  'table.trend.flat.label': 'Steady',
  'table.change.label': 'Change',
  'table.usually.label': 'usually {{value}}',
  'table.expand-all.label': 'Expand all',
  'table.collapse-all.label': 'Collapse all',
  'table.failed-inside.label_one': '{{count}} test failed',
  'table.failed-inside.label_other': '{{count}} tests failed',
  'table.flaky-inside.label_one': '{{count}} test was flaky',
  'table.flaky-inside.label_other': '{{count}} tests were flaky',
  'table.not-run.label': 'Did not run',
  'table.typical.label': 'Usual for this row',
  'table.legend.worse.label': 'Against the row’s median: worse',
  'table.legend.better.label': 'better',
  'table.legend.blank.label': 'Blank: did not run',
  'table.truncated.message': 'Some rows were left out',
  'table.empty.message': 'No tests match these filters.',
} as const;
