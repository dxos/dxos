//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Issues from './Issues.ts';

describe('Issues', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'code-index-issues-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const withIssues = <A>(body: (issues: Issues.Api) => Effect.Effect<A, Issues.IssuesError>) =>
    EffectEx.runPromise(Effect.scoped(Effect.flatMap(Issues.open(dir), body)));

  test('issues are numbered C-1, C-2 and keep what was filed, screenshot included', async ({ expect }) => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    const [first, second] = await withIssues((issues) =>
      Effect.all([
        issues.submit({
          text: 'badge wraps',
          state: '{"tab":"tree"}',
          metadata: '{}',
          screenshot: { bytes, type: 'image/jpeg' },
        }),
        issues.submit({ text: 'no icons', state: '{}', metadata: '{}' }),
      ]),
    );
    expect([first.id, second.id]).toEqual(['C-1', 'C-2']);
    expect(first).toMatchObject({
      status: 'open',
      text: 'badge wraps',
      state: '{"tab":"tree"}',
      screenshotType: 'image/jpeg',
    });

    // A second open of the same file sees the same tracker, as the CLI does while a server runs.
    const screenshot = await withIssues((issues) => issues.screenshot('c-1'));
    expect(screenshot && [...screenshot]).toEqual([...bytes]);
    expect(await withIssues((issues) => issues.screenshot('C-2'))).toBeUndefined();
  });

  test('a closed issue leaves the open list and keeps its note, and its number is not reused', async ({ expect }) => {
    const closed = await withIssues((issues) => issues.setStatus('C-1', 'closed', 'fixed in abc123'));
    expect(closed).toBe(true);
    expect(await withIssues((issues) => issues.setStatus('C-99', 'closed'))).toBe(false);

    const open = await withIssues((issues) => issues.list());
    expect(open.map((issue) => issue.id)).toEqual(['C-2']);
    const all = await withIssues((issues) => issues.list({ all: true }));
    expect(all.map((issue) => [issue.id, issue.status, issue.resolution])).toEqual([
      ['C-2', 'open', undefined],
      ['C-1', 'closed', 'fixed in abc123'],
    ]);

    const third = await withIssues((issues) => issues.submit({ text: 'next', state: '{}', metadata: '{}' }));
    expect(third.id).toBe('C-3');
  });

  test('a blocked issue stays listed with the open ones, and keeps its discussion in order', async ({ expect }) => {
    const blocked = await withIssues((issues) =>
      Effect.gen(function* () {
        yield* issues.setStatus('C-2', 'blocked');
        yield* issues.comment('C-2', { author: 'claude', text: 'waits on the multi-repo design' });
        yield* issues.comment('C-2', { author: 'user', text: 'agreed' });
        return yield* issues.comment('C-99', { author: 'claude', text: 'nobody' });
      }),
    );
    expect(blocked).toBe(false);
    const open = await withIssues((issues) => issues.list());
    expect(open.map((issue) => [issue.id, issue.status])).toEqual([
      ['C-3', 'open'],
      ['C-2', 'blocked'],
    ]);
    const discussion = await withIssues((issues) => issues.comments('c-2'));
    expect(discussion.map((entry) => [entry.author, entry.text])).toEqual([
      ['claude', 'waits on the multi-repo design'],
      ['user', 'agreed'],
    ]);
  });

  test('ids parse with or without the prefix, in either case', ({ expect }) => {
    expect(['C-12', 'c-12', '12', ' C-12 ', 'X-12', 'C-'].map(Issues.parseId)).toEqual([
      12,
      12,
      12,
      12,
      undefined,
      undefined,
    ]);
  });
});
