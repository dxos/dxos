//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as IssueMarkdown from './IssueMarkdown.ts';
import * as Issues from './Issues.ts';
import * as IssueSync from './IssueSync.ts';

const record = (
  number: number,
  fields: Partial<Omit<Issues.Issue, 'id' | 'number'>> = {},
  comments: Issues.Comment[] = [],
): Issues.IssueRecord => ({
  issue: {
    id: Issues.formatId(number),
    number,
    created: 1_765_000_000_000 + number,
    updated: 1_765_000_000_000 + number,
    status: 'open',
    text: `issue ${number}`,
    state: '{}',
    metadata: '{}',
    ...fields,
  },
  comments,
});

describe('IssueMarkdown', () => {
  test('a file parses back to exactly the issue it was written from', ({ expect }) => {
    const samples = [
      record(1),
      record(2, {
        status: 'closed',
        text: '## Steps\n\nclick the badge\n## State\n\\## Comments\n```js\nx\n```\n',
        resolution: 'fixed in abc123\n\nwith a test',
        screenshotType: 'image/jpeg',
        state: '{"tab":"tree","open":["a","b"],"nested":{"n":1.5}}',
        metadata: '{ "not": "canonical" }',
      }),
      record(3, { status: 'blocked', text: '', resolution: '' }, [
        { created: 1_765_000_000_123, author: 'claude', text: 'waits on the multi-repo design' },
        {
          created: 1_765_000_000_456,
          author: 'user · admin',
          text: '### 2026-01-01T00:00:00.000Z · me\nnot a heading',
        },
      ]),
      record(4, { state: 'not json ```` at all', metadata: '"a string"' }),
    ];
    for (const sample of samples) {
      const text = IssueMarkdown.format(sample);
      expect(IssueMarkdown.parseUnsafe(text)).toEqual(sample);
      expect(IssueMarkdown.format(IssueMarkdown.parseUnsafe(text))).toBe(text);
    }
  });

  test('canonical JSON is shown pretty-printed, and a heading in the text is not taken for structure', ({ expect }) => {
    const text = IssueMarkdown.format(record(5, { text: 'x\n## State\ny', state: '{"tab":"tree"}' }));
    expect(text).toContain('```json\n{\n  "tab": "tree"\n}\n```');
    expect(text).toContain('\n\\## State\n');
    expect(text.startsWith('---\nid: C-5\nstatus: open\ncreated: 2025-12-06T05:46:40.005Z\n')).toBe(true);
  });

  test('a malformed file is an IssuesError, not a crash', async ({ expect }) => {
    const error = await EffectEx.runPromise(Effect.flip(IssueMarkdown.parse('no frontmatter')));
    expect(error).toBeInstanceOf(Issues.IssuesError);
  });
});

describe('IssueSync.plan', () => {
  test('the later edit wins the fields, and the discussions are joined', ({ expect }) => {
    const shared = { created: 10, author: 'claude', text: 'found it' };
    const local = record(1, { updated: 100, status: 'open', screenshotType: 'image/png' }, [shared]);
    const committed = record(1, { updated: 200, status: 'closed', resolution: 'fixed' }, [
      shared,
      { created: 5, author: 'user', text: 'earlier' },
    ]);
    const result = IssueSync.plan([local], [committed]);
    expect(result.changes).toEqual([{ kind: 'merge', to: ['sqlite', 'md'], id: 'C-1' }]);
    const [merged] = result.sqlite;
    expect(merged.issue).toMatchObject({
      status: 'closed',
      resolution: 'fixed',
      updated: 200,
      screenshotType: 'image/png',
    });
    expect(merged.comments.map((entry) => entry.text)).toEqual(['earlier', 'found it']);
  });

  test('on equal records nothing moves; one-sided issues are copied across', ({ expect }) => {
    expect(IssueSync.plan([record(1)], [record(1)]).changes).toEqual([]);
    const result = IssueSync.plan([record(1)], [record(2)]);
    expect(result.changes).toEqual([
      { kind: 'copy', to: 'md', id: 'C-1' },
      { kind: 'copy', to: 'sqlite', id: 'C-2' },
    ]);
  });

  test('the same number for two different issues moves the markdown one to a fresh number', ({ expect }) => {
    const local = record(3, { created: 1, text: 'from the UI' });
    const committed = record(3, { created: 2, text: 'from the cloud' });
    const result = IssueSync.plan([record(1), local], [record(1), committed, record(4)]);
    expect(result.changes).toEqual([
      { kind: 'renumber', from: 'C-3', id: 'C-5' },
      { kind: 'copy', to: 'sqlite', id: 'C-4' },
    ]);
    expect(result.sqlite.map((entry) => [entry.issue.id, entry.issue.text])).toEqual([
      ['C-5', 'from the cloud'],
      ['C-4', 'issue 4'],
    ]);
    expect(result.md.map((entry) => [entry.issue.id, entry.issue.text])).toEqual([
      ['C-3', 'from the UI'],
      ['C-5', 'from the cloud'],
    ]);
  });
});

describe('IssueSync.sync', () => {
  let sqliteDir: string;
  let mdDir: string;

  beforeEach(async () => {
    sqliteDir = await mkdtemp(join(tmpdir(), 'code-index-issues-db-'));
    mdDir = await mkdtemp(join(tmpdir(), 'code-index-issues-md-'));
  });

  afterEach(async () => {
    await rm(sqliteDir, { recursive: true, force: true });
    await rm(mdDir, { recursive: true, force: true });
  });

  const run = <A>(body: (sqlite: Issues.Api, md: Issues.Api) => Effect.Effect<A, Issues.IssuesError>) =>
    EffectEx.runPromise(
      Effect.scoped(Effect.flatMap(Issues.open(sqliteDir), (sqlite) => body(sqlite, IssueMarkdown.open(mdDir)))),
    );

  test('a database and a markdown directory end with the same issues, screenshot kept', async ({ expect }) => {
    const bytes = new Uint8Array([1, 2, 3]);
    await run((sqlite, md) =>
      Effect.gen(function* () {
        yield* sqlite.submit({
          text: 'badge wraps',
          state: '{"tab":"tree"}',
          metadata: '{}',
          screenshot: { bytes, type: 'image/png' },
        });
        yield* sqlite.submit({ text: 'no icons', state: '{}', metadata: '{}' });
        yield* IssueSync.sync(sqlite, md);
      }),
    );
    expect((await readdir(mdDir)).sort()).toEqual(['C-1.md', 'C-2.md']);
    expect(await readFile(join(mdDir, 'C-1.md'), 'utf8')).toContain('screenshot: image/png');

    // The cloud run closes C-1 and files C-3 in markdown only.
    await run((_, md) =>
      Effect.gen(function* () {
        yield* md.setStatus('C-1', 'closed', 'fixed');
        yield* md.comment('C-1', { author: 'claude', text: 'fixed' });
        const filed = yield* md.submit({ text: 'found overnight', state: '{}', metadata: '{}' });
        expect(filed.id).toBe('C-3');
      }),
    );

    const { changes, all, comments, screenshot } = await run((sqlite, md) =>
      Effect.gen(function* () {
        const result = yield* IssueSync.sync(sqlite, md);
        return {
          changes: result.changes,
          all: yield* sqlite.list({ all: true }),
          comments: yield* sqlite.comments('C-1'),
          screenshot: yield* sqlite.screenshot('C-1'),
        };
      }),
    );
    expect(changes).toEqual([
      { kind: 'merge', to: ['sqlite'], id: 'C-1' },
      { kind: 'copy', to: 'sqlite', id: 'C-3' },
    ]);
    expect(all.map((issue) => [issue.id, issue.status, issue.resolution])).toEqual([
      ['C-3', 'open', undefined],
      ['C-2', 'open', undefined],
      ['C-1', 'closed', 'fixed'],
    ]);
    expect(comments.map((entry) => entry.text)).toEqual(['fixed']);
    expect(screenshot && [...screenshot]).toEqual([...bytes]);

    // A second sync finds nothing to do, and the database numbers on from the copied issue.
    const again = await run((sqlite, md) =>
      Effect.gen(function* () {
        const result = yield* IssueSync.sync(sqlite, md);
        const next = yield* sqlite.submit({ text: 'next', state: '{}', metadata: '{}' });
        return { changes: result.changes, next: next.id };
      }),
    );
    expect(again).toEqual({ changes: [], next: 'C-4' });
  });

  test('an issue filed on both sides under one number is renumbered on the markdown side', async ({ expect }) => {
    await run((sqlite, md) =>
      Effect.gen(function* () {
        yield* sqlite.submit({ text: 'from the UI', state: '{}', metadata: '{}' });
        yield* md.submit({ text: 'from the cloud', state: '{}', metadata: '{}' });
      }),
    );
    // Same number, different moment.
    const committed = await readFile(join(mdDir, 'C-1.md'), 'utf8');
    await writeFile(join(mdDir, 'C-1.md'), committed.replace(/created: \S+/, 'created: 2020-01-01T00:00:00.000Z'));

    const texts = await run((sqlite, md) =>
      Effect.gen(function* () {
        const result = yield* IssueSync.sync(sqlite, md);
        expect(result.changes).toEqual([{ kind: 'renumber', from: 'C-1', id: 'C-2' }]);
        const fromSqlite = yield* sqlite.list({ all: true });
        const fromMd = yield* md.list({ all: true });
        return [fromSqlite, fromMd].map((issues) => issues.map((issue) => [issue.id, issue.text]));
      }),
    );
    expect(texts).toEqual([
      [
        ['C-2', 'from the cloud'],
        ['C-1', 'from the UI'],
      ],
      [
        ['C-2', 'from the cloud'],
        ['C-1', 'from the UI'],
      ],
    ]);
  });
});
