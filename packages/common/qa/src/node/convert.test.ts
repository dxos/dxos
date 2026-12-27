//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import path from 'node:path';
import { describe, test } from 'vitest';

import { type Manifest } from '../Autocue.ts';
import { TestResult } from '../report.ts';
import { fromBenchEvents, fromBundle, fromDemos, fromPlaywright } from './convert.ts';

describe('fromPlaywright', () => {
  const report = {
    config: { rootDir: '/repo/packages/e2e/composer-e2e/src', metadata: { package: '@dxos/composer-e2e' } },
    suites: [
      {
        title: 'inbox.spec.ts',
        file: 'inbox.spec.ts',
        suites: [
          {
            title: 'Inbox',
            file: 'inbox.spec.ts',
            specs: [
              {
                title: 'sends a reply',
                file: 'inbox.spec.ts',
                line: 12,
                tags: ['QA-3', 'slow'],
                tests: [
                  {
                    projectName: 'webkit',
                    status: 'flaky',
                    results: [
                      { duration: 5000, error: { message: '\u001B[31mtimed out\u001B[0m' } },
                      {
                        duration: 900,
                        attachments: [{ name: 'trace', contentType: 'application/zip', path: '/t.zip' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  test('names a test by its describe blocks, not its file', ({ expect }) => {
    const [{ result, files }] = fromPlaywright(report, { workspaceRoot: '/repo', packageName: 'composer-e2e' });
    expect(Schema.decodeUnknownSync(TestResult)(result)).toEqual({
      path: ['@dxos/composer-e2e', 'Inbox', 'sends a reply'],
      variant: 'webkit',
      kind: 'e2e',
      file: 'packages/e2e/composer-e2e/src/inbox.spec.ts',
      line: 12,
      flows: ['QA-3'],
      status: 'flaky',
      durationMs: 900,
      score: 1,
      metrics: {},
      attempts: 2,
      error: { message: 'timed out' },
    });
    expect(files.map(({ name }) => name)).toEqual(['trace']);
  });
});

describe('fromBundle', () => {
  const result: TestResult = {
    path: ['@dxos/assistant-e2e', 'assistant-chat'],
    kind: 'perf',
    status: 'passed',
    durationMs: 90,
    score: 1,
    metrics: {},
  };
  const demo = { id: 'chat', title: 'Chat', chapters: [], recording: {}, videos: [] };
  const read = (demos: Manifest['demos']) => fromBundle({ format: 'autocue@1', title: 'Chat', demos }, '/bundle');

  test('a flow keeps its recording, and needs none', ({ expect }) => {
    const videos = [{ src: 'chat/video.webm', type: 'video/webm' }];
    expect(read([{ ...demo, perfcue: { result } }])).toEqual([{ result, files: [] }]);
    expect(read([{ ...demo, videos, perfcue: { result } }])[0].files).toEqual([
      { name: 'video', contentType: 'video/webm', path: '/bundle/chat/video.webm' },
    ]);
  });

  test('a demo that measured nothing is not a test', ({ expect }) => {
    expect(read([demo])).toEqual([]);
  });
});

describe('fromDemos', () => {
  const workspaceRoot = path.resolve(import.meta.dirname, '../../../../..');
  const demo: Manifest['demos'][number] = {
    id: 'plan',
    title: 'Plan a release',
    duration: 10,
    videos: [
      { src: 'plan/video.mp4', type: 'video/mp4' },
      { src: 'plan/video.webm', type: 'video/webm' },
    ],
    poster: 'plan/poster.jpg',
    chapters: [
      { at: 1, end: 4, title: 'Create a plan' },
      { at: 4, title: 'Run it' },
    ],
    recording: { recordedAt: '2026-12-01T10:00:00.000Z', flow: 'packages/plugins/plugin-qa/autocue/plan.mjs' },
    spec: { path: 'packages/plugins/plugin-qa/PLUGIN.mdl', test: 'QA-1', line: 1, lines: [], steps: [] },
  };
  const read = (demos: Manifest['demos']) =>
    fromDemos({ format: 'autocue@1', title: 'Plan', demos }, { root: '/bundle', workspaceRoot });

  test('a demo names the flow it shows, with a stage per chapter and one video', ({ expect }) => {
    const [{ result, files }] = read([demo]);
    expect(Schema.decodeUnknownSync(TestResult)(result)).toEqual(result);
    expect(result).toMatchObject({
      path: ['@dxos/plugin-qa', 'Plan a release'],
      kind: 'demo',
      flows: ['org.dxos.plugin.qa#QA-1'],
      durationMs: 10_000,
    });
    expect(result.stages?.map(({ name, offsetMs, durationMs }) => [name, offsetMs, durationMs])).toEqual([
      ['Create a plan', 1000, 3000],
      ['Run it', 4000, 6000],
    ]);
    expect(files.map(({ path }) => path)).toEqual(['/bundle/plan/video.mp4', '/bundle/plan/poster.jpg']);
  });

  test('a demo without a spec or a flow still has a package', ({ expect }) => {
    const [{ result }] = read([{ ...demo, spec: undefined, recording: {} }]);
    expect(result.path[0]).toBe('@dxos/dxos');
    expect(result.flows).toBeUndefined();
  });

  test('a performance flow is not also a demo', ({ expect }) => {
    const result: TestResult = {
      path: ['@dxos/assistant-e2e', 'assistant-chat'],
      kind: 'perf',
      status: 'passed',
      durationMs: 90,
      score: 1,
      metrics: {},
    };
    expect(read([{ ...demo, perfcue: { result } }])).toEqual([]);
  });
});

describe('fromBenchEvents', () => {
  test('each benchmark is a test, with its budget', ({ expect }) => {
    const properties = { kind: 'metric', direction: 'lower', target: 200, limit: 400, unit: 'µs' };
    const results = fromBenchEvents(
      [
        { properties: { ...properties, metric: 'echo > query > select', value: 250, score: 0.8 } },
        { properties: { kind: 'overall', score: 0.8 } },
      ],
      '@dxos/echo-client-e2e',
    );
    expect(results).toHaveLength(1);
    expect(Schema.decodeUnknownSync(TestResult)(results[0])).toEqual(results[0]);
    expect(results[0]).toMatchObject({
      path: ['@dxos/echo-client-e2e', 'echo', 'query', 'select'],
      status: 'passed',
      durationMs: 0.25,
      metrics: { perCall: { value: 250, unit: 'µs', target: 200, limit: 400, score: 0.8 } },
    });
  });
});
