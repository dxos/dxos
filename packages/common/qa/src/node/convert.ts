//
// Copyright 2026 DXOS.org
//

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { type Manifest } from '../Autocue.ts';
import { type Stage, type TestResult, type TestStatus, type Unit } from '../report.ts';

// eslint-disable-next-line no-control-regex
const ANSI = /\u001B\[[0-9;]*m/g;

const MAX_ERROR = 4_000;

/** Runners color failure messages even when they write to a file. */
export const cleanError = (message: string): string => message.replace(ANSI, '').slice(0, MAX_ERROR);

/** A test that is not a performance flow scores 1 when it passed in the end. */
export const binaryScore = (status: TestStatus): number => (status === 'passed' || status === 'flaky' ? 1 : 0);

//
// Playwright. The slice of its JSON report this reads; `@playwright/test` does not export the serialized shape.
//

type PlaywrightAttachment = { name: string; contentType: string; path?: string };

type PlaywrightAttempt = {
  duration?: number;
  startTime?: string;
  error?: { message?: string; stack?: string };
  attachments?: PlaywrightAttachment[];
};

type PlaywrightTest = { projectName?: string; status?: string; results?: PlaywrightAttempt[] };

type PlaywrightSpec = { title: string; file?: string; line?: number; tags?: string[]; tests?: PlaywrightTest[] };

type PlaywrightSuite = { title?: string; file?: string; specs?: PlaywrightSpec[]; suites?: PlaywrightSuite[] };

export type PlaywrightReport = {
  /** `metadata.package` is what `e2ePreset` puts there; `rootDir` is what a spec's `file` is relative to. */
  config?: { rootDir?: string; metadata?: { package?: string } };
  suites?: PlaywrightSuite[];
};

/** A result with the files it left on disk, which are hashed and uploaded when it is pushed. */
export type LocalResult = { result: TestResult; files: PlaywrightAttachment[] };

/** An unknown status counts as a failure: a silent drop would look like the suite shrinking. */
const playwrightStatus = (status: string | undefined): TestStatus => {
  switch (status) {
    case 'expected':
      return 'passed';
    case 'flaky':
      return 'flaky';
    case 'skipped':
      return 'skipped';
    default:
      return 'failed';
  }
};

const FLOW_TAG = /^@?(?:[a-z-]+:)?QA-\d+$/;

const walk = function* (
  suites: readonly PlaywrightSuite[],
  trail: readonly string[],
): Generator<[PlaywrightSpec, readonly string[]]> {
  for (const suite of suites) {
    // The top suite of a report is the file; only the describe blocks under it belong in the name.
    const isFile = suite.file !== undefined && suite.title === suite.file;
    const next = isFile || !suite.title ? trail : [...trail, suite.title];
    for (const spec of suite.specs ?? []) {
      yield [spec, next];
    }
    yield* walk(suite.suites ?? [], next);
  }
};

export type PlaywrightOptions = {
  workspaceRoot: string;
  /** Used for a report that does not say which package it is of. */
  packageName: string;
};

/** One result per test and browser. */
export const fromPlaywright = (
  report: PlaywrightReport,
  { workspaceRoot, packageName }: PlaywrightOptions,
): LocalResult[] => {
  const rootDir = report.config?.rootDir;
  const fileOf = (file: string) => (rootDir ? path.relative(workspaceRoot, path.join(rootDir, file)) : file);
  return [...walk(report.suites ?? [], [])].flatMap(([spec, trail]) =>
    (spec.tests ?? []).map((test): LocalResult => {
      const status = playwrightStatus(test.status);
      const attempts = test.results ?? [];
      const last = attempts.at(-1);
      const flows = (spec.tags ?? []).filter((tag) => FLOW_TAG.test(tag)).map((tag) => tag.replace(/^@/, ''));
      const failure = attempts.findLast(({ error }) => error?.message)?.error;
      return {
        result: {
          path: [report.config?.metadata?.package ?? packageName, ...trail, spec.title],
          ...(test.projectName ? { variant: test.projectName } : {}),
          kind: 'e2e',
          ...(spec.file ? { file: fileOf(spec.file) } : {}),
          ...(spec.line === undefined ? {} : { line: spec.line }),
          ...(flows.length > 0 ? { flows } : {}),
          status,
          ...(last?.startTime ? { startedAt: last.startTime } : {}),
          durationMs: last?.duration ?? 0,
          score: binaryScore(status),
          metrics: {},
          ...(attempts.length > 1 ? { attempts: attempts.length } : {}),
          ...(failure?.message ? { error: { message: cleanError(failure.message) } } : {}),
        },
        files: attempts.flatMap(({ attachments }) => attachments ?? []).filter(({ path }) => path !== undefined),
      };
    }),
  );
};

//
// Benchmarks and performance flows.
//

/** One line of `test-results/echo-bench/score.events.ndjson`. */
export type ScoreEvent = { properties: Record<string, string | number | boolean | null> };

const UNITS: readonly Unit[] = ['ns', 'µs', 'ms', 'bytes', 'count', 'ops/s', 'ratio'];

const numberAt = (event: ScoreEvent, key: string): number | undefined => {
  const value = event.properties[key];
  return typeof value === 'number' ? value : undefined;
};

const MILLISECONDS: Partial<Record<Unit, number>> = { ns: 1e-6, µs: 1e-3, ms: 1 };

/** One result per benchmark; its id reads `<describe block> > <title>`. */
export const fromBenchEvents = (events: readonly ScoreEvent[], packageName: string): TestResult[] =>
  events.flatMap((event): TestResult[] => {
    const { kind, metric: id, unit: rawUnit, direction } = event.properties;
    if (kind !== 'metric' || typeof id !== 'string') {
      return [];
    }
    const score = numberAt(event, 'score') ?? 0;
    const value = numberAt(event, 'value');
    const target = numberAt(event, 'target');
    const limit = numberAt(event, 'limit');
    const unit = UNITS.find((candidate) => candidate === rawUnit);
    return [
      {
        path: [packageName, ...id.split(' > ')],
        kind: 'perf',
        status: value === undefined ? 'failed' : 'passed',
        durationMs: (value ?? 0) * ((unit && MILLISECONDS[unit]) ?? 0),
        score,
        metrics:
          value === undefined
            ? {}
            : {
                perCall: {
                  value,
                  ...(unit ? { unit } : {}),
                  ...(direction === 'higher' ? { direction } : {}),
                  ...(target === undefined ? {} : { target }),
                  ...(limit === undefined ? {} : { limit }),
                  score,
                },
              },
      },
    ];
  });

/** The performance flows of a bundle the performance harness wrote at `root`, each with its recording. */
export const fromBundle = ({ demos }: Manifest, root: string): LocalResult[] =>
  demos.flatMap(({ perfcue, videos }) =>
    perfcue
      ? [
          {
            result: perfcue.result,
            files: videos.map(({ src, type }) => ({
              name: 'video',
              contentType: type ?? 'video/webm',
              path: path.join(root, src),
            })),
          },
        ]
      : [],
  );

const packageOf = (workspaceRoot: string, file: string): string | undefined => {
  let directory = path.dirname(file);
  while (directory !== '.' && !directory.startsWith('..')) {
    const manifest = path.join(workspaceRoot, directory, 'package.json');
    if (existsSync(manifest)) {
      return JSON.parse(readFileSync(manifest, 'utf8')).name;
    }
    directory = path.dirname(directory);
  }
  return undefined;
};

const specIdOf = (workspaceRoot: string, file: string): string => {
  const source = path.join(workspaceRoot, file);
  const id = existsSync(source) && readFileSync(source, 'utf8').match(/^---\n[\s\S]*?^id:\s*(\S+)\s*$/m)?.[1];
  return id || file;
};

export type DemoOptions = {
  /** The directory of the bundle. */
  root: string;
  workspaceRoot: string;
};

/**
 * The recorded demos of a bundle, each a test of kind `demo` whose stages are its chapters. It counts as
 * passed, since a demo checks nothing. A demo that measured something is left to `fromBundle`.
 */
export const fromDemos = ({ demos }: Manifest, { root, workspaceRoot }: DemoOptions): LocalResult[] =>
  demos.flatMap(({ title, duration = 0, videos, poster, chapters, recording, spec, perfcue }) => {
    if (perfcue) {
      return [];
    }
    const source = spec?.path ?? recording.flow;
    const owner = (source && packageOf(workspaceRoot, source)) ?? '@dxos/dxos';
    const [video] = videos;
    return [
      {
        result: {
          path: [owner, title],
          kind: 'demo',
          ...(recording.flow ? { file: recording.flow } : {}),
          ...(spec ? { flows: [`${specIdOf(workspaceRoot, spec.path)}#${spec.test}`] } : {}),
          status: 'passed',
          ...(recording.recordedAt ? { startedAt: recording.recordedAt } : {}),
          durationMs: duration * 1000,
          score: 1,
          metrics: {},
          stages: chapters.map(({ at, end, title }, index): Stage => ({
            name: title,
            status: 'passed',
            offsetMs: at * 1000,
            durationMs: Math.max(0, (end ?? chapters[index + 1]?.at ?? duration) - at) * 1000,
            metrics: {},
          })),
        },
        // One copy, since the others are the same take in another encoding.
        files: [
          ...(video
            ? [{ name: 'video', contentType: video.type ?? 'video/webm', path: path.join(root, video.src) }]
            : []),
          ...(poster ? [{ name: 'poster', contentType: 'image/jpeg', path: path.join(root, poster) }] : []),
        ],
      },
    ];
  });
