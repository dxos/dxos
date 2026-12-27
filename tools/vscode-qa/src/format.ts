//
// Copyright 2026 DXOS.org
//

import { type TestTotals } from '@dxos/qa';

import { type FlowResults, type State, type Summary, summarize } from './summary.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const formatAge = (at: string | number, now: number): string => {
  const age = now - (typeof at === 'number' ? at : Date.parse(at));
  return age < MINUTE
    ? 'just now'
    : age < HOUR
      ? `${Math.floor(age / MINUTE)} min ago`
      : age < 2 * DAY
        ? `${Math.floor(age / HOUR)} h ago`
        : `${Math.floor(age / DAY)} days ago`;
};

export const formatDuration = (ms: number): string =>
  ms < 1
    ? '<1 ms'
    : ms < 1000
      ? `${Math.round(ms)} ms`
      : ms < MINUTE
        ? `${(ms / 1000).toFixed(1)} s`
        : `${(ms / MINUTE).toFixed(1)} min`;

/** Rounded, but never to 100% or 0% when it is not. */
export const formatRate = (rate: number): string => {
  if (rate === 0 || rate === 1) {
    return `${rate * 100}%`;
  }
  const percent = rate * 100;
  if (percent < 1) {
    return '<1%';
  }
  return percent > 99 ? `${Math.min(99.9, Math.floor(percent * 10) / 10)}%` : `${Math.round(percent)}%`;
};

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

const ICONS: Record<State, string> = {
  failing: '$(error) failing',
  flaky: '$(warning)',
  passing: '$(pass)',
  skipped: '$(debug-step-over)',
};

const LAST: Record<TestTotals['last']['status'], string> = {
  passed: 'passed',
  failed: 'failed',
  flaky: 'flaky',
  skipped: 'skipped',
};

const describeSummary = ({ state, runs, counts, successRate, flakyRate, last }: Summary, now: number): string[] =>
  runs === 0
    ? [`${ICONS[state]} skipped in all ${plural(counts.skipped, 'run')}`, `last ${formatAge(last.startedAt, now)}`]
    : [
        `${ICONS[state]} ${plural(runs, 'run')}`,
        `${formatRate(successRate)} passed`,
        flakyRate > 0 ? `flaky ${formatRate(flakyRate)}` : 'not flaky',
        `last ${LAST[last.status]} ${formatAge(last.startedAt, now)}`,
      ];

const NONE = '$(circle-slash)';

/** The line above a test. */
export const testLens = (summary: Summary | undefined, days: number, now: number): string =>
  summary
    ? [
        ...describeSummary(summary, now),
        ...(summary.durationMs === undefined ? [] : [formatDuration(summary.durationMs)]),
      ].join(' · ')
    : `${NONE} not run in the last ${plural(days, 'day')}`;

/** The line above a flow. */
export const flowLens = ({ tests, demos, notRun }: FlowResults, days: number, now: number): string => {
  const summary = summarize(tests);
  const [demo] = demos;
  return [
    ...(summary
      ? [
          ...describeSummary(summary, now),
          plural(tests.length, 'test'),
          ...(notRun.length > 0 ? [`${notRun.length} more did not run`] : []),
        ]
      : [
          notRun.length > 0
            ? `${NONE} automated by ${plural(notRun.length, 'test')}, not run in the last ${plural(days, 'day')}`
            : `${NONE} no test automates it`,
        ]),
    ...(demo ? [`demo recorded ${formatAge(demo.last.startedAt, now)}`] : []),
  ].join(' · ');
};

/** Text from a result as plain Markdown, in one line of a table. */
const escape = (text: string): string => text.replace(/\s+/g, ' ').replace(/[\\`*_{}[\]()#+\-.!|<>&~$]/g, '\\$&');

const fence = (text: string): string => {
  const ticks = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(([run]) => run.length + 1)));
  return `${ticks}text\n${text}\n${ticks}`;
};

const row = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;

/** One line for each test or browser. */
const formatTable = (tests: readonly TestTotals[], nameOf: (test: TestTotals) => string, now: number): string =>
  [
    row(['', 'Runs', 'Passed', 'Flaky', 'Failed', 'Skipped', 'Mean time', 'Last']),
    row(['---', '--:', '--:', '--:', '--:', '--:', '--:', '---']),
    ...tests.map((test) => {
      const { passed, failed, flaky, skipped } = test.counts;
      const { status, startedAt } = test.last;
      return row([
        escape(nameOf(test)),
        String(passed + failed + flaky),
        String(passed),
        String(flaky),
        String(failed),
        String(skipped),
        test.durationMs === undefined ? '' : formatDuration(test.durationMs),
        `${status === 'failed' ? `**${LAST[status]}**` : LAST[status]} ${formatAge(startedAt, now)}`,
      ]);
    }),
  ].join('\n');

const formatErrors = (tests: readonly TestTotals[], nameOf: (test: TestTotals) => string): string[] =>
  tests.flatMap((test) => (test.last.error ? [`Last error, ${escape(nameOf(test))}:`, fence(test.last.error)] : []));

export type HoverContext = { days: number; branch: string; readAt: string; now: number };

const formatScope = ({ days, branch, readAt, now }: HoverContext): string =>
  `QA service · last ${plural(days, 'day')} · ${branch ? `branch ${escape(branch)}` : 'all branches'} · read ${formatAge(readAt, now)}`;

const variantOf = ({ variant, kind }: TestTotals): string => variant ?? kind;

/** What the hover on a test says. */
export const testHover = (tests: readonly TestTotals[], context: HoverContext): string =>
  [
    formatScope(context),
    ...(tests.length > 0
      ? [formatTable(tests, variantOf, context.now), ...formatErrors(tests, variantOf)]
      : ['No result under this name. A renamed test starts a new history.']),
  ].join('\n\n');

const nameOf = ({ path, variant }: TestTotals): string =>
  `${path.join(' › ')}${variant === undefined ? '' : ` (${variant})`}`;

/** What the hover on a flow says. */
export const flowHover = ({ tests, demos, notRun }: FlowResults, context: HoverContext): string =>
  [
    formatScope(context),
    ...(tests.length > 0 ? [formatTable(tests, nameOf, context.now), ...formatErrors(tests, nameOf)] : []),
    ...(notRun.length > 0 ? [`Not run:\n${notRun.map((entry) => `- ${escape(entry)}`).join('\n')}`] : []),
    ...(tests.length + notRun.length === 0 ? ['No test automates this flow.'] : []),
    ...(demos.length > 0
      ? [
          `Demos, which check nothing:\n${demos
            .map(
              ({ path, last }) => `- ${escape(path.slice(1).join(' › '))}, ${formatAge(last.startedAt, context.now)}`,
            )
            .join('\n')}`,
        ]
      : []),
  ].join('\n\n');
