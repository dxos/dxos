//
// Copyright 2026 DXOS.org
//

/** Strings of the trends design, keyed for `QaNamespace.key`. */
export const resultsTrendsTranslations = {
  'trends.tree.label': 'Tests',
  'trends.expand.label': 'Expand',
  'trends.collapse.label': 'Collapse',
  'trends.resize.label': 'Resize the list of tests',
  'trends.no-tests.message': 'No tests match these filters.',
  'trends.no-metrics.message': 'A group has no metrics of its own. Choose a test.',
  'trends.no-values.message': 'No values recorded',
  'trends.chart.label': '{{name}}, {{measure}} over runs',
  'trends.sparkline.label': '{{name}}: {{measure}} over runs',
  'trends.worse.label': '{{change}} worse',
  'trends.better.label': '{{change}} better',
  'trends.flat.label': '{{change}}',
  'trends.baseline-title.label': 'Against {{value}}, the median of the runs before the last {{count}}',
  'trends.last-seen.label': 'last ran {{date}}',
  'trends.count-worse.label': '{{count}} worse',
  'trends.count-better.label': '{{count}} better',
  'trends.count-steady.label': '{{count}} steady',
  'trends.previous.label': 'vs run before',
  'trends.not-run.label': 'Did not run',
  'trends.unnamed-branch.label': 'no branch',
  'trends.selected-run.label': 'Run of {{date}}',
  'trends.clear-run.label': 'Clear the selected run',
  'trends.legend-trend.label': 'Trend',
  'trends.legend-variance.label': 'Variance',
  'trends.legend-baseline.label': 'Median before',
  'trends.legend-failed.label': 'Failed',
  'trends.legend-flaky.label': 'Flaky',
  'trends.legend-missing.label': 'Did not run',
} as const;
