//
// Copyright 2026 DXOS.org
//

/** Strings of the charts, keyed for `QaNamespace.key`. */
export const resultsChartsTranslations = {
  'charts.left-out.message': 'The {{shown}} of {{count}} that moved the most',
  'charts.show-all.label': 'Show all',
  'charts.no-metrics.message': 'Only tests and stages have metrics. Choose one.',
  'charts.no-values.message': 'No values recorded',
  'charts.chart.label': '{{name}}, {{measure}} over runs',
  'charts.worse.label': '{{change}} worse',
  'charts.better.label': '{{change}} better',
  'charts.flat.label': '{{change}}',
  'charts.baseline-title.label': 'The median of the last {{count}} runs, against {{value}} before them',
  'charts.last-seen.label': 'last ran {{date}}',
  'charts.count-worse.label': '{{count}} worse',
  'charts.count-better.label': '{{count}} better',
  'charts.count-steady.label': '{{count}} steady',
  'charts.previous.label': 'vs run before',
  'charts.not-run.label': 'Did not run',
  'charts.unnamed-branch.label': 'no branch',
  'charts.selected-run.label': 'Run of {{date}}',
  'charts.clear-run.label': 'Clear the selected run',
  'charts.legend-trend.label': 'Trend',
  'charts.legend-variance.label': 'Variance',
  'charts.legend-baseline.label': 'Median before',
  'charts.legend-failed.label': 'Failed',
  'charts.legend-flaky.label': 'Flaky',
  'charts.legend-missing.label': 'Did not run',
} as const;
