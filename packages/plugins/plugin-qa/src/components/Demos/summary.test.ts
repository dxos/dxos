//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Artifact, type Demo } from '@dxos/qa';

import { demoFlows, demoId, demoPackage, demoStill, demoTitle, demoVideo, hostedUrl } from './summary.ts';

const artifact = (kind: Artifact['kind'], url?: string): Artifact => ({
  name: kind,
  kind,
  contentType: 'application/octet-stream',
  sha256: '0'.repeat(64),
  size: 1,
  ...(url === undefined ? {} : { url }),
});

type Parts = { id?: string; url?: string; path?: string[]; artifacts?: Artifact[] };

const makeDemo = ({
  id = 'run',
  url,
  path = ['@dxos/plugin-qa', 'Work through a plan'],
  artifacts,
}: Parts = {}): Demo => ({
  run: {
    run: { id, name: 'Demo', trigger: 'local', startedAt: '2026-12-24T00:00:00Z', ...(url ? { url } : {}) },
    source: { repository: 'dxos/dxos', commit: 'a'.repeat(40) },
    machines: [],
    counts: { passed: 1, failed: 0, flaky: 0, skipped: 0 },
    durationMs: 1,
  },
  test: {
    path,
    kind: 'demo',
    flows: ['org.dxos.plugin.qa#QA-1', 'org.dxos.other#QA-9'],
    status: 'passed',
    durationMs: 1,
    score: 1,
    metrics: {},
    ...(artifacts ? { artifacts } : {}),
  },
});

describe('a demo', () => {
  test('is another one when it is recorded again', ({ expect }) => {
    expect(demoId(makeDemo({ id: 'first' }))).not.toBe(demoId(makeDemo({ id: 'second' })));
  });

  test('has a title without its package, also when it names no package', ({ expect }) => {
    expect([demoPackage(makeDemo()), demoTitle(makeDemo())]).toEqual(['plugin-qa', 'Work through a plan']);
    const bare = makeDemo({ path: ['Tour'] });
    expect([demoPackage(bare), demoTitle(bare)]).toEqual([undefined, 'Tour']);
  });

  test('links to its page only on the web', ({ expect }) => {
    expect(hostedUrl(makeDemo({ url: 'https://dx.pub/demo/qa/' }))).toBe('https://dx.pub/demo/qa/');
    for (const url of ['javascript:alert(1)', 'http://dx.pub/demo/', 'not an address']) {
      expect(hostedUrl(makeDemo({ url }))).toBeUndefined();
    }
    expect(hostedUrl(makeDemo())).toBeUndefined();
  });

  test('has a still and a video only where they can be fetched', ({ expect }) => {
    const demo = makeDemo({ artifacts: [artifact('screenshot', 'https://qa.test/still'), artifact('video')] });
    expect(demoStill(demo)).toBe('https://qa.test/still');
    expect(demoVideo(demo)).toBeUndefined();
  });

  test('names a flow by its title when the specs have it', ({ expect }) => {
    const flow = {
      id: 'org.dxos.plugin.qa#QA-1',
      test: 'QA-1',
      title: 'Record a run against a plan',
      package: '@dxos/plugin-qa',
      file: 'packages/plugins/plugin-qa/PLUGIN.mdl',
      automated: [],
    };
    expect(demoFlows(makeDemo(), [flow])).toEqual([
      { id: flow.id, test: 'QA-1', title: flow.title },
      { id: 'org.dxos.other#QA-9', test: 'org.dxos.other#QA-9' },
    ]);
  });
});
