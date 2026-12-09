//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Indexer from '../Indexer.ts';
import * as Store from '../Store.ts';
import * as Changes from './Changes.ts';
import * as Protocol from './Protocol.ts';

/**
 * A feature branch against `main` in a real repository: each declaration it touches is listed with
 * what the change means to a caller, and what it only formats, moves or renames is not listed at all.
 */

const git = (root: string, ...args: string[]) =>
  promisify(execFile)('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', ...args], {
    cwd: root,
  });

const BASE = `/** Adds. */
export const add = (a: number, b: number): number => {
  return a + b;
};

export const sub = (a: number, b: number): number => a - b;

/** Documented. */
export const mul = (a: number, b: number): number => a * b;

export const fmt = (a: number): string => String(a);

const helper = () => 1;

export class Box {
  width = 1;

  grow(by: number): number {
    return this.width + by;
  }
}

export const moved = (value: string): string => value.trim();

export const renamed = (value: string): string => value.toUpperCase();
`;

const HEAD = `/** Adds. */
export const add = (a: number, b: number): number => {
  return b + a;
};

export const sub = (a: number, b: number, c = 0): number => a - b - c;

/** Multiplies. */
export const mul = (a: number, b: number): number => a * b;

export const fmt = (a: number): string =>
  String(a);

const helper = () => 2;

export class Box {
  width = 1;

  grow(by: number): number {
    return by + this.width;
  }

  shrink(): void {}
}

export const shouted = (value: string): string => value.toUpperCase();

export const added = 1;
`;

describe('Changes', () => {
  let root: string;
  let dir: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'code-index-changes-'));
    dir = join(root, 'node_modules', '.code-index');
    const src = join(root, 'packages', 'lib', 'src');
    await mkdir(src, { recursive: true });
    await writeFile(join(root, 'packages', 'lib', 'package.json'), JSON.stringify({ name: '@fixture/lib' }));
    await writeFile(join(root, '.gitignore'), 'node_modules\n');
    await writeFile(join(src, 'api.ts'), BASE);
    await writeFile(join(src, 'same.ts'), 'export const same = 1;\n');
    await git(root, 'init', '--quiet', '-b', 'main');
    await git(root, 'add', '-A');
    await git(root, 'commit', '--quiet', '-m', 'base');

    await git(root, 'checkout', '--quiet', '-b', 'feature');
    await writeFile(join(src, 'api.ts'), HEAD);
    // Moved here unchanged from api.ts, and a file renamed unchanged: neither is a change to review.
    await writeFile(join(src, 'other.ts'), 'export const moved = (value: string): string => value.trim();\n');
    await git(root, 'mv', 'packages/lib/src/same.ts', 'packages/lib/src/same2.ts');
    // A package the branch adds is not in the index, which is built from the working tree checked out below.
    await mkdir(join(root, 'packages', 'fresh', 'src'), { recursive: true });
    await writeFile(join(root, 'packages', 'fresh', 'package.json'), JSON.stringify({ name: '@fixture/fresh' }));
    await writeFile(join(root, 'packages', 'fresh', 'src', 'index.ts'), 'export const hello = 1;\n');
    await git(root, 'add', '-A');
    await git(root, 'commit', '--quiet', '-m', 'feature');
    await git(root, 'checkout', '--quiet', 'main');

    // Packages come from the index; the comparison itself is read from git.
    await EffectEx.runPromise(
      Effect.scoped(Effect.provide(Indexer.run({ root, workers: 1, reasoners: [] }), Store.layer(dir))),
    );
    await git(root, 'checkout', '--quiet', 'feature');
  }, 120_000);

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const withChanges = <A, E>(body: (changes: Effect.Success<ReturnType<typeof Changes.make>>) => Effect.Effect<A, E>) =>
    EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (store) => Effect.flatMap(Changes.make(store, root), body)),
          Store.layer(dir),
        ),
      ),
    );

  const children = (compare: Protocol.Comparison, id: string) =>
    withChanges((changes) => changes.children([id], compare)).then(([result]) => result.children);

  const feature: Protocol.Comparison = { _tag: 'Refs', base: 'main', head: 'feature' };

  test('a branch lists the packages and files it changed, new packages included, moves and renames left out', async ({
    expect,
  }) => {
    const [repo] = await children(feature, Protocol.TREE_ROOT);
    expect(repo.detail).toBe('feature vs main');
    const packages = await children(feature, repo.id);
    expect(packages.map((node) => [node.label, node.kind, node.change])).toEqual([
      ['@fixture/fresh', 'package', 'api'],
      ['@fixture/lib', 'package', 'api'],
    ]);
    const files = await children(feature, packages[1].id);
    expect(files.map((node) => [node.label, node.status, node.change])).toEqual([['src/api.ts', 'modified', 'api']]);
  });

  test('each changed declaration says whether a caller sees it, and formatting is no change', async ({ expect }) => {
    const [file] = await children(feature, 'chg:pkg:packages/lib');
    const declarations = await children(feature, file.id);
    expect(declarations.map((node) => [node.label, node.status, node.change])).toEqual([
      ['add', 'modified', 'impl'],
      ['sub', 'modified', 'api'],
      ['mul', 'modified', 'docs'],
      ['helper', 'modified', 'impl'],
      ['Box', 'modified', 'api'],
      ['added', 'added', 'api'],
    ]);
    const box = declarations.find((node) => node.label === 'Box');
    expect(box?.branch).toBe(true);
    const members = await children(feature, box?.id ?? '');
    expect(members.map((node) => [node.label, node.kind, node.status, node.change])).toEqual([
      ['grow', 'member', 'modified', 'impl'],
      ['shrink', 'member', 'added', 'api'],
    ]);
  });

  test('a card carries the declaration at both versions', async ({ expect }) => {
    const source = await withChanges((changes) => changes.source('chg:sym:packages/lib/src/api.ts|sub', feature));
    expect(source).toMatchObject({
      title: 'sub',
      path: 'packages/lib/src/api.ts',
      line: 6,
      status: 'modified',
      change: 'api',
      before: 'export const sub = (a: number, b: number): number => a - b;',
      code: 'export const sub = (a: number, b: number, c = 0): number => a - b - c;',
    });
  });

  test('the working tree is compared with its uncommitted and untracked files', async ({ expect }) => {
    await writeFile(join(root, 'packages', 'lib', 'src', 'fresh.ts'), 'export const fresh = 1;\n');
    const worktree: Protocol.Comparison = { _tag: 'Worktree', base: 'main' };
    const files = await children(worktree, 'chg:pkg:packages/lib');
    expect(files.map((node) => [node.label, node.status])).toEqual([
      ['src/api.ts', 'modified'],
      ['src/fresh.ts', 'added'],
    ]);
    expect((await children(worktree, files[1].id)).map((node) => [node.label, node.change])).toEqual([
      ['fresh', 'api'],
    ]);
  });

  test("a story module's named value exports read as stories, its types and meta as what they are", async ({
    expect,
  }) => {
    const path = join(root, 'packages', 'lib', 'src', 'Box.stories.ts');
    await writeFile(
      path,
      [
        'export type StoryProps = { flow: boolean };',
        "export default { title: 'lib/Box' };",
        'export const Default = {};',
        'export function Down() {}',
        '',
      ].join('\n'),
    );
    try {
      const worktree: Protocol.Comparison = { _tag: 'Worktree', base: 'main' };
      const files = await children(worktree, 'chg:pkg:packages/lib');
      const stories = files.find((node) => node.label === 'src/Box.stories.ts');
      expect((await children(worktree, stories?.id ?? '')).map((node) => [node.label, node.detail])).toEqual([
        ['StoryProps', 'type'],
        ['default', expect.not.stringMatching(/^story$/)],
        ['Default', 'story'],
        ['Down', 'story'],
      ]);
    } finally {
      await rm(path);
    }
  });

  test('refs lists the branches to compare', async ({ expect }) => {
    const refs = await withChanges((changes) => changes.refs);
    expect(refs.current).toBe('feature');
    expect([...refs.branches].toSorted()).toEqual(['feature', 'main']);
  });
});

describe('declared', () => {
  test('a type and a value of one name are one declaration: both texts, the value its kind', ({ expect }) => {
    const found = Changes.declared(
      'x.ts',
      'export type Id = string;\nexport const Id = (value: string): Id => value;\n',
    );
    expect([...found.keys()]).toEqual(['Id']);
    expect(found.get('Id')).toMatchObject({
      kind: 'function',
      line: 1,
      text: 'export type Id = string;\n\nexport const Id = (value: string): Id => value;',
    });
  });

  test('a change to either declaration of a merged name changes that one entity', ({ expect }) => {
    const before = Changes.declared('x.ts', 'export interface Db { a: number }\nexport const Db = 1;\n');
    const after = Changes.declared('x.ts', 'export interface Db { a: string }\nexport const Db = 1;\n');
    expect(Changes.entities(before, after).map((entity) => [entity.name, entity.change])).toEqual([['Db', 'api']]);
  });

  test('a declaration exported by a later `export { }` is exported', ({ expect }) => {
    const before = Changes.declared('x.ts', 'const make = (a: number) => a;\nexport { make };\n');
    const after = Changes.declared('x.ts', 'const make = (a: string) => a;\nexport { make };\n');
    expect(Changes.entities(before, after).map((entity) => entity.change)).toEqual(['api']);
  });

  test('a changed re-export is an API change', ({ expect }) => {
    const before = Changes.declared('x.ts', "export { a } from './a.ts';\n");
    const after = Changes.declared('x.ts', "export { a as b } from './a.ts';\n");
    expect(Changes.entities(before, after).map((entity) => [entity.name, entity.status, entity.change])).toEqual([
      ['a', 'removed', 'api'],
      ['b', 'added', 'api'],
    ]);
  });
});
