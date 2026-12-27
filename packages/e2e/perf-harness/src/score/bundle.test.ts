//
// Copyright 2026 DXOS.org
//

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, onTestFinished, test } from 'vitest';

import { type Autocue } from '@dxos/qa';

import { bundleStageRun, measuredFlows, scoreStageRun } from './run.ts';

const SOURCE = { package: '@dxos/assistant-e2e', file: 'src/perf-chat.spec.ts', command: 'moon run chat:perf' };

type Row = { stage: string; stageIndex: number; wallMs: number; ok?: boolean; [key: string]: unknown };

const setup = (rows: ReadonlyArray<Row>) => {
  const workspaceRoot = mkdtempSync(path.join(tmpdir(), 'perf-bundle-'));
  onTestFinished(() => rmSync(workspaceRoot, { recursive: true, force: true }));
  const dir = path.join(workspaceRoot, 'test-results', 'perf');
  mkdirSync(path.join(dir, 'artifacts'), { recursive: true });
  const complete = rows.map((row): Row & { ok: boolean } => ({
    flow: 'chat',
    scale: 'blank',
    iteration: 0,
    ok: true,
    ...row,
  }));
  const lines = (values: readonly unknown[]) => values.map((value) => JSON.stringify(value) + '\n').join('');
  writeFileSync(path.join(dir, 'chat-measure.rows.ndjson'), lines(complete));
  writeFileSync(
    path.join(dir, 'chat-measure-0.events.ndjson'),
    lines(complete.filter(({ ok }) => ok).map(({ video: _, ...properties }) => ({ properties }))),
  );
  return { workspaceRoot, dir };
};

const read = (root: string): Autocue.Demo[] => JSON.parse(readFileSync(path.join(root, 'autocue.json'), 'utf8')).demos;

const FLOW = { flow: 'chat', suite: 'chat', title: 'Chat', source: SOURCE };

const boot = { stage: 'boot', stageIndex: 0, wallMs: 100 };
const send = { stage: 'send', stageIndex: 1, wallMs: 50 };

describe('writeBundle', () => {
  test('a flow with no recording is a demo of its stages, laid end to end', ({ expect }) => {
    const [demo] = read(bundleStageRun({ ...setup([send, boot]), ...FLOW }));
    expect(demo.videos).toEqual([]);
    expect(demo.chapters).toEqual([
      { at: 0, end: 0.1, title: 'boot' },
      { at: 0.1, end: 0.15, title: 'send' },
    ]);
    expect(demo.perfcue?.result).toMatchObject({
      path: ['@dxos/assistant-e2e', 'chat'],
      variant: 'blank',
      kind: 'perf',
      status: 'passed',
      score: 1,
    });
  });

  test('a stage that always failed fails the flow; one that sometimes failed is flaky', ({ expect }) => {
    const failed = { ...send, ok: false, error: 'timed out' };
    const flaky = read(bundleStageRun({ ...setup([boot, send, { ...failed, iteration: 1 }]), ...FLOW }));
    expect(flaky[0].perfcue?.result.status).toBe('flaky');
    const { result } = read(bundleStageRun({ ...setup([boot, failed]), ...FLOW }))[0].perfcue ?? {};
    expect(result).toMatchObject({ status: 'failed', error: { message: 'send: timed out' } });
    expect(result?.stages?.map(({ status }) => status)).toEqual(['passed', 'failed']);
  });

  test('a recording is copied in, and the chapters are on its clock', ({ expect }) => {
    const video = (offsetMs: number) => ({ video: { file: 'artifacts/take.webm', offsetMs } });
    const target = setup([
      { ...boot, ...video(1000) },
      { ...send, ...video(5000) },
    ]);
    writeFileSync(path.join(target.dir, 'artifacts/take.webm'), 'video');
    const root = bundleStageRun({ ...target, ...FLOW });
    const [demo] = read(root);
    expect(demo.chapters.map(({ at }) => at)).toEqual([1, 5]);
    expect(demo.videos.map(({ src }) => existsSync(path.join(root, src)))).toEqual([true]);
  });

  test('each fixture is a demo, with its own budgets and score', ({ expect }) => {
    const target = setup([boot, { ...boot, scale: 'busy', wallMs: 600 }]);
    scoreStageRun({
      ...target,
      ...FLOW,
      scale: 'blank',
      extraScales: [{ scale: 'busy', prefix: 'busy', group: 'busy space' }],
      budgets: {
        'wall > boot': { target: 100, limit: 200, unit: 'ms' },
        'busy > wall > boot': { target: 300, limit: 600, unit: 'ms' },
      },
      budgetsFile: 'budgets.json',
    });
    const results = read(path.join(target.dir, 'bundles', 'chat-chat')).map(({ perfcue }) => perfcue?.result);
    expect(results.map((result) => [result?.variant, result?.score, result?.stages?.[0].durationMs])).toEqual([
      ['blank', 1, 100],
      ['busy', 0.5, 600],
    ]);
  });

  test('the flows of a directory are those with measured rows', ({ expect }) => {
    expect(measuredFlows(setup([boot]).dir)).toEqual(['chat']);
  });
});
