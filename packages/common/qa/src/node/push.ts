//
// Copyright 2026 DXOS.org
//

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { type Manifest } from '../Autocue.ts';
import { reportId, testId } from '../identity.ts';
import { SERVICE_KEY } from '../key.ts';
import { type Artifact, REPORT_FORMAT, type RunReport, type TestResult } from '../report.ts';
import { type Context, readCommits, readContext } from './context.ts';
import {
  type LocalResult,
  type ScoreEvent,
  fromBenchEvents,
  fromBundle,
  fromDemos,
  fromPlaywright,
} from './convert.ts';

const REPORT_TIMEOUT = 60_000;
const ARTIFACTS_TIMEOUT = 300_000;
const MAX_ARTIFACT_BYTES = 100 * 1024 * 1024;

export type LocalFile = { path: string; contentType: string; sha256: string };

export type Collected = { report: RunReport; files: LocalFile[] };

const list = (directory: string, suffix: string): string[] =>
  existsSync(directory)
    ? readdirSync(directory)
        .filter((name) => name.endsWith(suffix))
        .sort()
        .map((name) => path.join(directory, name))
    : [];

/** The events of an NDJSON file. */
export const parseLines = (text: string): ScoreEvent[] =>
  text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));

const KINDS: [RegExp, Artifact['kind']][] = [
  [/^video\//, 'video'],
  [/^image\//, 'screenshot'],
  [/zip$/, 'trace'],
  [/^text\//, 'log'],
];

const hashFile = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

const withArtifacts = ({ result, files }: LocalResult, uploads: Map<string, LocalFile>): TestResult => {
  const artifacts = files.flatMap(({ name, contentType, path: file }): Artifact[] => {
    if (!file || !existsSync(file) || statSync(file).size > MAX_ARTIFACT_BYTES) {
      return [];
    }
    const sha256 = hashFile(file);
    uploads.set(sha256, { path: file, contentType, sha256 });
    const kind = KINDS.find(([pattern]) => pattern.test(contentType))?.[1] ?? 'other';
    return [{ name, kind, contentType, sha256, size: statSync(file).size }];
  });
  return artifacts.length > 0 ? { ...result, artifacts } : result;
};

/** Each test once, as it last ran: a package's projects write a file when run together and one each when run alone. */
export const latestOfEach = (tests: readonly TestResult[]): TestResult[] => {
  const latest = new Map<string, TestResult>();
  for (const test of tests) {
    // With the file, so that two tests of one name are both counted.
    const key = `${testId(test)}/${test.file ?? ''}`;
    if ((test.startedAt ?? '') >= (latest.get(key)?.startedAt ?? '')) {
      latest.set(key, test);
    }
  }
  return [...latest.values()];
};

/**
 * Drops the Playwright tests that drive a performance flow whose bundle is here: the bundle says the same and more. A
 * flow that wrote no bundle keeps its Playwright test, which says why.
 */
export const withoutDrivers = (tests: readonly TestResult[]): TestResult[] => {
  const measured = new Set(tests.flatMap(({ kind, file }) => (kind === 'perf' && file ? [file] : [])));
  return tests.filter(({ kind, file }) => kind !== 'e2e' || !file || !measured.has(file));
};

export type CollectOptions = {
  workspaceRoot: string;
  env: Record<string, string | undefined>;
  warn: (message: string) => void;
};

const markerOf = (workspaceRoot: string) => path.join(workspaceRoot, 'test-results', 'qa-reports', '.pushed');

/** Results written before this were sent already, and would come back as a new run. */
export const markPushed = (workspaceRoot: string): void => {
  const marker = markerOf(workspaceRoot);
  mkdirSync(path.dirname(marker), { recursive: true });
  writeFileSync(marker, new Date().toISOString());
};

/** Everything the runners left under `test-results` since the last push, as one report; undefined for nothing. */
export const collect = ({ workspaceRoot, env, warn }: CollectOptions): Collected | undefined => {
  const results = path.join(workspaceRoot, 'test-results');
  const uploads = new Map<string, LocalFile>();
  const tests: TestResult[] = [];
  let startedAt = Number.POSITIVE_INFINITY;

  const marker = markerOf(workspaceRoot);
  const pushedAt = existsSync(marker) ? statSync(marker).mtimeMs : 0;

  const read = (file: string, parse: (text: string) => TestResult[]) => {
    try {
      if (statSync(file).mtimeMs <= pushedAt) {
        return;
      }
      tests.push(...parse(readFileSync(file, 'utf8')));
      startedAt = Math.min(startedAt, statSync(file).mtimeMs);
    } catch (error) {
      // A reporter that crashed while writing is when the other suites' results matter most.
      warn(`skipped ${path.relative(workspaceRoot, file)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  for (const file of list(path.join(results, 'qa-reports'), '.json')) {
    read(file, (text) => JSON.parse(text).tests);
  }
  for (const file of list(path.join(results, 'playwright', 'report'), '.json')) {
    read(file, (text) =>
      fromPlaywright(JSON.parse(text), { workspaceRoot, packageName: path.basename(file, '.json') }).map((local) =>
        withArtifacts(local, uploads),
      ),
    );
  }
  const bundles = path.join(results, 'perf', 'bundles');
  for (const root of list(bundles, '')) {
    const file = path.join(root, 'autocue.json');
    if (existsSync(file)) {
      read(file, (text) => fromBundle(JSON.parse(text), root).map((local) => withArtifacts(local, uploads)));
    }
  }
  const bench = path.join(results, 'echo-bench', 'score.events.ndjson');
  if (existsSync(bench)) {
    read(bench, (text) => fromBenchEvents(parseLines(text), '@dxos/echo-client-e2e'));
  }
  if (tests.length === 0) {
    return undefined;
  }

  const starts = tests.flatMap(({ startedAt: start }) => (start ? [Date.parse(start)] : []));
  const context: Context = readContext({
    cwd: workspaceRoot,
    env,
    startedAt: new Date(starts.reduce((first, start) => Math.min(first, start), startedAt)).toISOString(),
  });
  const { run, shard } = context;
  const commits = readCommits(workspaceRoot, context.source.commit);
  return {
    report: {
      format: REPORT_FORMAT,
      id: reportId({ runId: run.id, attempt: run.attempt, shard }),
      run: { ...run, finishedAt: new Date().toISOString() },
      ...(shard ? { shard } : {}),
      source: context.source,
      ...(commits.length ? { commits } : {}),
      machine: context.machine,
      tests: latestOfEach(withoutDrivers(tests)),
    },
    files: [...uploads.values()],
  };
};

export type CollectBundleOptions = {
  /** The directory of an autocue bundle. */
  root: string;
  /** The page it is hosted at. */
  url?: string;
  workspaceRoot: string;
  env: Record<string, string | undefined>;
};

/** The demos of a packed autocue bundle as one report, of the commit they were recorded at; undefined for none. */
export const collectBundle = ({ root, url, workspaceRoot, env }: CollectBundleOptions): Collected | undefined => {
  const manifest: Manifest = JSON.parse(readFileSync(path.join(root, 'autocue.json'), 'utf8'));
  const uploads = new Map<string, LocalFile>();
  const tests = [...fromDemos(manifest, { root, workspaceRoot }), ...fromBundle(manifest, root)].map((local) =>
    withArtifacts(local, uploads),
  );
  if (tests.length === 0) {
    return undefined;
  }
  const { recording } = manifest.demos[0];
  const startedAt = tests[0].startedAt ?? manifest.created ?? new Date().toISOString();
  const context = readContext({ cwd: workspaceRoot, env, startedAt });
  const { commit = context.source.commit, branch, dirty } = recording.git ?? {};
  // By the take, so that packing it again replaces what was sent and is not another run.
  const runId = `demo-${testId(tests[0])}-${Date.parse(startedAt)}`;
  const commits = readCommits(workspaceRoot, commit);
  return {
    report: {
      format: REPORT_FORMAT,
      id: reportId({ runId }),
      run: { id: runId, name: 'Demo', trigger: 'local', startedAt, ...(url ? { url } : {}) },
      source: {
        repository: context.source.repository,
        commit,
        ...(branch ? { branch } : {}),
        ...(dirty === undefined ? {} : { dirty }),
      },
      ...(commits.length ? { commits } : {}),
      machine: context.machine,
      tests,
    },
    files: [...uploads.values()],
  };
};

export type SendOptions = { url: string; token: string; warn: (message: string) => void };

const expectOk = async (response: Response, what: string): Promise<void> => {
  if (!response.ok) {
    throw new Error(`${what}: ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
};

/** Uploads the files, then the report, so a stored report names no file that is missing. */
export const send = async ({ report, files }: Collected, { url, token, warn }: SendOptions): Promise<void> => {
  const base = url.replace(/\/+$/, '');
  const authorization = `Bearer ${token}`;
  const missing = new Set<string>();
  const deadline = AbortSignal.timeout(ARTIFACTS_TIMEOUT);
  for (const { path: file, contentType, sha256 } of files) {
    try {
      const target = `${base}/artifacts/${sha256}`;
      const stored = await fetch(target, { method: 'HEAD', headers: { authorization }, signal: deadline });
      if (!stored.ok) {
        const headers = { authorization, 'content-type': contentType };
        const body = new Uint8Array(readFileSync(file));
        await expectOk(await fetch(target, { method: 'PUT', headers, body, signal: deadline }), 'upload refused');
      }
    } catch (error) {
      missing.add(sha256);
      warn(`could not upload ${path.basename(file)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const complete: RunReport = {
    ...report,
    tests: report.tests.map((test) =>
      test.artifacts ? { ...test, artifacts: test.artifacts.filter(({ sha256 }) => !missing.has(sha256)) } : test,
    ),
  };
  const response = await fetch(`${base}/service/${SERVICE_KEY}/pushReport`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json', 'content-encoding': 'gzip' },
    body: new Uint8Array(gzipSync(JSON.stringify(complete))),
    signal: AbortSignal.timeout(REPORT_TIMEOUT),
  });
  await expectOk(response, 'report refused');
};
