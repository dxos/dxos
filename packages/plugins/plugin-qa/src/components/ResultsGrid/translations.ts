//
// Copyright 2026 DXOS.org
//

export const resultsGridTranslations = {
  'results-grid.label': 'Test results',
  'results-grid.tests.label_one': '{{count}} test',
  'results-grid.tests.label_other': '{{count}} tests',
  'results-grid.runs.label_one': '{{count}} run',
  'results-grid.runs.label_other': '{{count}} runs',
  'results-grid.trend.label': '{{measure}} trend',
  'results-grid.trend.description': 'The last 5 runs against those before',
  'results-grid.trend.better.label': 'Better',
  'results-grid.trend.worse.label': 'Worse',
  'results-grid.trend.flat.label': 'Steady',
  'results-grid.change.label': 'Change',
  'results-grid.usually.label': 'usually {{value}}',
  'results-grid.expand-all.label': 'Expand all',
  'results-grid.collapse-all.label': 'Collapse all',
  'results-grid.failed-inside.label_one': '{{count}} test failed',
  'results-grid.failed-inside.label_other': '{{count}} tests failed',
  'results-grid.flaky-inside.label_one': '{{count}} test was flaky',
  'results-grid.flaky-inside.label_other': '{{count}} tests were flaky',
  'results-grid.not-run.label': 'Did not run',
  'results-grid.typical.label': 'Usual for this row',
  'results-grid.legend.worse.label': 'Against the row’s median: worse',
  'results-grid.legend.better.label': 'better',
  'results-grid.legend.blank.label': 'Blank: did not run',
  'results-grid.truncated.message': 'Some rows were left out',
  'results-grid.empty.message': 'No tests match these filters.',
} as const;
