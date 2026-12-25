//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { TestResult } from '../report.ts';
import { type ScoreEvent, fromBenchEvents, fromPlaywright, fromScoreEvents } from './convert.ts';

describe('fromPlaywright', () => {
  const report = {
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
    const [{ result, files }] = fromPlaywright(report, 'composer-e2e');
    expect(Schema.decodeUnknownSync(TestResult)(result)).toEqual({
      path: ['composer-e2e', 'Inbox', 'sends a reply'],
      variant: 'webkit',
      kind: 'e2e',
      file: 'inbox.spec.ts',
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

describe('fromScoreEvents', () => {
  const event = (metric: string, value: number | null, score: number): ScoreEvent => ({
    properties: {
      suite: 'chat',
      flow: 'assistant-chat',
      scale: 'blank',
      kind: 'metric',
      metric,
      value,
      target: 100,
      limit: 200,
      unit: 'ms',
      direction: 'lower',
      score,
    },
  });
  const overall: ScoreEvent = { properties: { suite: 'chat', kind: 'overall', score: 0.8 } };

  test('groups metrics by stage and keeps each budget', ({ expect }) => {
    const [result] = fromScoreEvents([
      event('wall > boot', 90, 1),
      event('cpu > boot', 150, 0.7),
      event('run > total tab CPU', 400, 0.5),
      overall,
    ]);
    expect(Schema.decodeUnknownSync(TestResult)(result)).toEqual(result);
    expect(result).toMatchObject({ path: ['chat', 'perf', 'assistant-chat'], variant: 'blank', score: 0.8 });
    expect(result.stages).toHaveLength(1);
    expect(result.stages?.[0]).toMatchObject({ name: 'boot', durationMs: 90 });
    expect(result.stages?.[0].metrics.cpu).toEqual({ value: 150, unit: 'ms', target: 100, limit: 200, score: 0.7 });
    expect(Object.keys(result.metrics)).toEqual(['total tab CPU']);
  });

  test('a stage nothing measured is a failure', ({ expect }) => {
    const [result] = fromScoreEvents([event('wall > boot', 90, 1), event('wall > send', null, 0.01)]);
    expect(result.status).toBe('failed');
    expect(result.stages?.map(({ status }) => status)).toEqual(['passed', 'failed']);
  });

  test('an extra fixture is a variant of its own', ({ expect }) => {
    const results = fromScoreEvents([event('wall > boot', 90, 1), event('busy > wall > boot', 300, 0.2), overall]);
    expect(results.map(({ variant, score }) => [variant, score])).toEqual([
      ['blank', 1],
      ['busy', 0.2],
    ]);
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
      path: ['@dxos/echo-client-e2e', 'bench', 'echo', 'query', 'select'],
      status: 'passed',
      durationMs: 0.25,
      metrics: { perCall: { value: 250, unit: 'µs', target: 200, limit: 400, score: 0.8 } },
    });
  });
});
