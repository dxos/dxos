//
// Copyright 2026 DXOS.org
//

/** Strings of the charts, keyed for `QaNamespace.key`. */
export const runChartTranslations = {
  'charts.no-values.message': 'No values recorded',
  'charts.chart.label': '{{name}}, {{measure}} over runs',
  'charts.worse.label': '{{change}} worse',
  'charts.better.label': '{{change}} better',
  'charts.flat.label': '{{change}}',
  'charts.baseline-title.label': 'The median of the last {{count}} runs, against {{value}} before them',
  'charts.last-seen.label': 'last ran {{date}}',
  'charts.previous.label': 'vs run before',
  'charts.not-run.label': 'Did not run',
} as const;
