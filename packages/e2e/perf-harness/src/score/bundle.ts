//
// Copyright 2026 DXOS.org
//

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { type Autocue, type Metric, type Stage, type TestResult, type TestStatus } from '@dxos/qa';

import { type StageRow } from '../types.ts';
import { type ScoreReport, geometricMean } from './score.ts';
import { unitOfId } from './stages.ts';

/** Where a run's bundles are, inside the directory of its rows, so they are cleared and uploaded with them. */
export const BUNDLES_DIR = 'bundles';

/** What the reader of a bundle needs to find the flow and run it again. */
export type FlowSource = {
  /** The npm package the flow belongs to, which every test's name starts with. */
  package: string;
  /** The Playwright spec, relative to the workspace. */
  file: string;
  /** The `.mdl` test it automates, as `<file> test <id>`. */
  mdl?: string;
  /** The command that measures it. */
  command: string;
};

/** One fixture the flow was measured on; `prefix` is what its metric ids start with, if anything. */
export type Fixture = { scale?: string; prefix?: string };

export type WriteBundleOptions = {
  workspaceRoot: string;
  /** The directory of the run's rows. */
  dir: string;
  flow: string;
  suite: string;
  title: string;
  report: ScoreReport;
  fixtures: ReadonlyArray<Fixture>;
  source: FlowSource;
  /** Set when the run measured other things than the flow's normal one, such as `counters`. */
  pass?: string;
};

/** Rows of a flow's `measure` runs, failed stages included, which the event batches leave out. */
export const readRows = (dir: string, flow: string): StageRow[] => {
  const file = path.join(dir, `${flow}-measure.rows.ndjson`);
  return existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line))
    : [];
};

const DURATION = 'wall';
const WHOLE_RUN = 'run';

type Reading = { metric: string; stage?: string; score?: number; weight: number; value?: Metric };

/** The readings of one fixture: ids are `[<prefix> > ]<metric> > <stage>`, or `run > <metric>` for the whole flow. */
const readingsOf = (
  { metrics, unbudgeted }: ScoreReport,
  { prefix }: Fixture,
  prefixes: readonly string[],
): Reading[] => {
  const own = (id: string): string | undefined => {
    const found = prefixes.find((candidate) => id.startsWith(`${candidate} > `));
    return found === prefix ? (found ? id.slice(found.length + 3) : id) : undefined;
  };
  const split = (id: string) => {
    const [head, ...rest] = id.split(' > ');
    const subject = rest.join(' > ');
    return head === WHOLE_RUN ? { metric: subject } : { metric: head, stage: subject };
  };
  return [
    ...metrics.flatMap(({ id, value, budget: { weight = 1, ...budget }, score }): Reading[] => {
      const local = own(id);
      return local === undefined
        ? []
        : [
            {
              ...split(local),
              score,
              weight,
              // A budgeted metric nothing measured has no value: its stage never completed.
              ...(Number.isFinite(value) ? { value: { value, ...budget, score } } : {}),
            },
          ];
    }),
    ...unbudgeted.flatMap(({ id, value }): Reading[] => {
      const local = own(id);
      return local === undefined ? [] : [{ ...split(local), weight: 1, value: { value, unit: unitOfId(local) } }];
    }),
  ];
};

const toSeconds = (ms: number): number => Math.round(ms) / 1000;

const metricsOf = (readings: readonly Reading[]) =>
  Object.fromEntries(readings.flatMap(({ metric, value }) => (value ? [[metric, value] as const] : [])));

const scoreOf = (readings: readonly Reading[]): number | undefined => {
  const scored = readings.flatMap(({ score, weight }) => (score === undefined ? [] : [{ score, weight }]));
  return scored.length > 0 ? geometricMean(scored) : undefined;
};

/** A stage that failed in some iterations and completed in others is flaky, as a retried test is. */
const statusOf = (rows: readonly StageRow[], measured: boolean): TestStatus => {
  const failed = rows.filter(({ ok }) => !ok).length;
  return rows.length === 0
    ? measured
      ? 'passed'
      : 'failed'
    : failed === 0
      ? 'passed'
      : failed < rows.length
        ? 'flaky'
        : 'failed';
};

type Recorded = { file: string; stages: Map<string, { at: number; end: number }> };

/** The latest iteration that was recorded, with where each stage is in its video. */
const recordingOf = (rows: readonly StageRow[], dir: string): Recorded | undefined => {
  const file = rows.findLast(({ video }) => video && existsSync(path.join(dir, video.file)))?.video?.file;
  return (
    (file && {
      file: path.join(dir, file),
      stages: new Map(
        rows.flatMap(({ stage, wallMs, video }) =>
          video?.file === file ? [[stage, { at: video.offsetMs, end: video.offsetMs + wallMs }] as const] : [],
        ),
      ),
    }) ||
    undefined
  );
};

const toDemo = (
  { workspaceRoot, dir, flow, title, report, fixtures, source, pass }: WriteBundleOptions,
  fixture: Fixture,
  root: string,
): Autocue.Demo => {
  const { scale, prefix } = fixture;
  const prefixes = fixtures.flatMap(({ prefix }) => prefix ?? []);
  const readings = readingsOf(report, fixture, prefixes);
  const rows = readRows(dir, flow).filter((row) => scale === undefined || row.scale === scale);
  const names = new Set([
    ...[...rows].sort((left, right) => left.stageIndex - right.stageIndex).map(({ stage }) => stage),
    ...readings.flatMap(({ stage }) => stage ?? []),
  ]);
  const recorded = recordingOf(rows, dir);

  let elapsedMs = 0;
  const stages = [...names].map((name): Stage => {
    const own = readings.filter(({ stage }) => stage === name);
    const durationMs = own.find(({ metric }) => metric === DURATION)?.value?.value ?? 0;
    const offsetMs = recorded ? recorded.stages.get(name)?.at : elapsedMs;
    elapsedMs += durationMs;
    const score = scoreOf(own);
    return {
      name,
      status: statusOf(
        rows.filter(({ stage }) => stage === name),
        own.some(({ value }) => value !== undefined),
      ),
      ...(offsetMs === undefined ? {} : { offsetMs }),
      durationMs,
      ...(score === undefined ? {} : { score }),
      metrics: metricsOf(own),
    };
  });

  const status = (['failed', 'flaky'] as const).find((status) => stages.some((stage) => stage.status === status));
  const failure = rows.find(({ error }) => error);
  const startedAt = rows.map(({ startedAt }) => startedAt).find((value) => value !== undefined);
  const variant = [prefix ?? scale ?? rows[0]?.scale, pass].filter(Boolean).join(' ');
  const result: TestResult = {
    path: [source.package, flow],
    ...(variant ? { variant } : {}),
    kind: 'perf',
    file: source.file,
    status: status ?? 'passed',
    ...(startedAt ? { startedAt } : {}),
    durationMs: elapsedMs,
    // The suite's overall score covers every fixture, so it is this result's only when there is one.
    score:
      (fixtures.length === 1 && report.metrics.length > 0 ? report.overall : scoreOf(readings)) ??
      (status === 'failed' ? 0 : 1),
    metrics: metricsOf(readings.filter(({ stage }) => stage === undefined)),
    stages,
    ...(failure?.error ? { error: { message: `${failure.stage}: ${failure.error}` } } : {}),
  };

  const id = [flow, prefix].filter(Boolean).join('-');
  mkdirSync(path.join(root, id), { recursive: true });
  const perfcue = `${id}/perfcue.json`;
  writeFileSync(path.join(root, perfcue), JSON.stringify(result, null, 2) + '\n');
  const video = recorded && `${id}/video.webm`;
  if (recorded && video) {
    copyFileSync(recorded.file, path.join(root, video));
  }

  const chapters = stages.flatMap(({ name, offsetMs, durationMs }): Autocue.Chapter[] =>
    offsetMs === undefined
      ? []
      : [
          {
            at: toSeconds(offsetMs),
            end: toSeconds(recorded?.stages.get(name)?.end ?? offsetMs + durationMs),
            title: name,
          },
        ],
  );
  const recording = recordingDetails(workspaceRoot, source, startedAt);
  return {
    id,
    title: prefix ? `${title} (${prefix})` : title,
    duration: Math.max(0, ...chapters.map(({ at, end }) => end ?? at)),
    videos: video ? [{ src: video, type: 'video/webm' }] : [],
    chapters,
    recording,
    perfcue: { file: perfcue, result },
    prompt: promptOf(recording, source),
  };
};

const recordingDetails = (
  workspaceRoot: string,
  source: FlowSource,
  recordedAt = new Date().toISOString(),
): Autocue.Recording => {
  const git = (...args: string[]) => {
    try {
      return execFileSync('git', args, {
        cwd: workspaceRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return undefined;
    }
  };
  // Rebuilt from its parts, since a remote's address can carry a credential.
  const repository = git('remote', 'get-url', 'origin')?.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1];
  const branch = process.env.GITHUB_HEAD_REF || process.env.GITHUB_REF_NAME || git('branch', '--show-current');
  const commit = git('rev-parse', 'HEAD');
  return {
    recordedAt,
    target: 'browser',
    ...(commit
      ? {
          git: {
            commit,
            ...(branch ? { branch } : {}),
            dirty: Boolean(git('status', '--porcelain', '--untracked-files=no')),
            ...(repository ? { remote: `https://github.com/${repository}` } : {}),
          },
        }
      : {}),
    flow: source.file,
    ...(source.mdl ? { mdl: source.mdl } : {}),
  };
};

const promptOf = ({ git }: Autocue.Recording, { file, command }: FlowSource): string =>
  [
    git?.commit && `Check out commit \`${git.commit}\`${git.remote ? ` of ${git.remote}` : ''}.`,
    `Then measure the performance flow \`${file}\` with \`${command}\`, and compare the bundle it writes with this one.`,
  ]
    .filter(Boolean)
    .join('\n\n');

/**
 * Writes a flow's result as an autocue bundle, one demo per fixture: its stages as chapters, what each measured, and
 * the video where an iteration was recorded. Returns the bundle's directory.
 */
export const writeBundle = (options: WriteBundleOptions): string => {
  const { dir, suite, flow, title, fixtures } = options;
  const root = path.join(dir, BUNDLES_DIR, `${suite}-${flow}`);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const manifest: Autocue.Manifest = {
    format: 'autocue@1',
    title,
    created: new Date().toISOString(),
    demos: fixtures.map((fixture) => toDemo(options, fixture, root)),
  };
  writeFileSync(path.join(root, 'autocue.json'), JSON.stringify(manifest, null, 2) + '\n');
  return root;
};
