//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { type Manifest } from '../Autocue.ts';
import { TestResult } from '../report.ts';
import { fromBenchEvents, fromBundle, fromPlaywright } from './convert.ts';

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
