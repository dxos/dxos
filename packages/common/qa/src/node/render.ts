//
// Copyright 2026 DXOS.org
//

import { type Suspects } from '../commits.ts';
import { type Counts, type History, type RunSummary } from '../matrix.ts';
import { type TestResult } from '../report.ts';
import { type TestTotals } from '../totals.ts';
import { type Failure, flakyRate } from './read.ts';

const SHOWN_COMMITS = 10;
const ERROR_LINES = 12;
const STACK_LINES = 12;

const short = (hash: string): string => hash.slice(0, 10);

const moment = (time: string): string => `${time.slice(0, 16).replace('T', ' ')} UTC`;

const scored = ({ passed, failed, flaky }: Counts): number => passed + failed + flaky;

const clip = (text: string, lines: number): string[] => {
  const all = text.trim().split('\n');
  return all.length > lines ? [...all.slice(0, lines), `… ${all.length - lines} more lines`] : all;
};

const nameOf = ({ path, variant, kind }: Pick<TestTotals, 'path' | 'variant' | 'kind'>): string =>
  `${path.join(' › ')} [${[kind, variant].filter(Boolean).join(', ')}]`;

const formatRunName = ({ run, source }: RunSummary): string =>
  `${run.name} ${moment(run.startedAt)} at ${short(source.commit)}${source.dirty ? ' with uncommitted changes' : ''}`;

export const renderRuns = (runs: readonly RunSummary[]): string[] =>
  runs.map((summary) => {
    const { run, source, counts } = summary;
    const totals = `${counts.failed} failed, ${counts.flaky} flaky, ${counts.passed} passed, ${counts.skipped} skipped`;
    return `${formatRunName(summary)} on ${source.branch ?? 'no branch'}: ${totals}\n  id ${run.id}${run.url ? `  ${run.url}` : ''}`;
  });

export const renderSuspects = (suspects: Suspects | undefined): string[] => {
  switch (suspects?.type) {
    case 'commits': {
      const { commits } = suspects;
      return [
        `one of ${commits.length} commits:`,
        ...commits.slice(0, SHOWN_COMMITS).map(({ hash, author, title }) => `  ${short(hash)} ${title} (${author})`),
        ...(commits.length > SHOWN_COMMITS ? [`  … ${commits.length - SHOWN_COMMITS} more`] : []),
      ];
    }
    case 'same':
      return ['the last good run tested the same commit, so the test is flaky or its environment changed'];
    case 'uncommitted':
      return ['one of the two runs had uncommitted changes, so no commit can be named'];
    case 'no-earlier':
      return ['no earlier run of it passed, so no commit can be named'];
    default:
      return ['the commits between the two runs are not known'];
  }
};

const indent = (lines: readonly string[], by = '     '): string[] => lines.map((line) => `${by}${line}`);

export const renderFailure = ({ test, beginning, command }: Failure, index: number): string => {
  const { counts, last, file, testId } = test;
  return [
    `${index + 1}. ${nameOf(test)}`,
    ...indent([
      `id      ${testId}`,
      ...(file ? [`file    ${file}`] : []),
      `failed  in ${counts.failed} of ${scored(counts)} runs, last ${moment(last.startedAt)}`,
      ...(beginning
        ? [
            `began   ${formatRunName(beginning.failedAt)}`,
            ...(beginning.passedAt
              ? [`passed  ${formatRunName(beginning.passedAt)} on ${beginning.passedAt.source.branch ?? 'no branch'}`]
              : []),
            ...renderSuspects(beginning.suspects).map((line, at) => `${at === 0 ? 'cause   ' : '        '}${line}`),
          ]
        : []),
      ...(last.error
        ? clip(last.error, ERROR_LINES).map((line, at) => `${at === 0 ? 'error   ' : '        '}${line}`)
        : []),
      ...(command ? [`run     ${command}`] : []),
    ]),
  ].join('\n');
};

export const renderFlaky = (test: TestTotals, index: number): string =>
  [
    `${index + 1}. ${nameOf(test)}`,
    ...indent([
      `id      ${test.testId}`,
      ...(test.file ? [`file    ${test.file}`] : []),
      `flaky   in ${test.counts.flaky} of ${scored(test.counts)} runs (${Math.round(flakyRate(test) * 100)}%)`,
    ]),
  ].join('\n');

export const renderTotals = (test: TestTotals): string => {
  const { passed, failed, flaky, skipped } = test.counts;
  return `${test.last.status.padEnd(7)} ${test.testId}  ${nameOf(test)}  ${passed} passed, ${failed} failed, ${flaky} flaky, ${skipped} skipped`;
};

const formatMetrics = (metrics: Record<string, number>): string =>
  Object.entries(metrics)
    .map(([name, value]) => `${name}=${Math.round(value * 100) / 100}`)
    .join(' ');

export const renderHistory = (history: History): string[] => [
  nameOf(history),
  ...history.entries.map(({ run, cell }) =>
    [
      `  ${cell.status.padEnd(7)}`,
      `${formatRunName(run)} on ${run.source.branch ?? 'no branch'}`,
      `${Math.round(cell.durationMs)} ms`,
      formatMetrics(cell.metrics),
    ]
      .filter(Boolean)
      .join('  '),
  ),
];

export const renderResult = ({ status, error, stages, artifacts }: TestResult): string[] => [
  ...(error
    ? [
        ...clip(error.message, 40),
        // Vitest and Playwright differ in whether the stack repeats the message.
        ...(error.stack ? clip(error.stack.replace(error.message, ''), STACK_LINES) : []),
      ]
    : [`${status}, with no error`]),
  ...(stages ?? []).filter((stage) => stage.status === 'failed').map(({ name }) => `failed stage: ${name}`),
  ...(artifacts ?? []).map(({ name, kind, url }) => `${kind} ${name}: ${url ?? 'not stored'}`),
];
