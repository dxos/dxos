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
import * as Ontology from '../Ontology.ts';
import * as Reasoner from '../Reasoner.ts';
import * as Store from '../Store.ts';
import * as Changes from './Changes.ts';
import * as Protocol from './Protocol.ts';
import * as Search from './Search.ts';
import * as Tree from './Tree.ts';

/**
 * The repository tree over a real index of a one-package workspace: directories down to the
 * package, its entrypoints by the subpath keys its manifest declares, and each entry's exports.
 */

const git = (root: string, ...args: string[]) => promisify(execFile)('git', args, { cwd: root });

describe('Tree', () => {
  let root: string;
  let dir: string;

  const pkg = Ontology.packageIri('@fixture/lib').value;
  const file = (path: string) => Ontology.fileIri(`packages/lib/src/${path}`).value;
  const symbol = (path: string, name: string) => Ontology.symbolIri(`packages/lib/src/${path}`, name).value;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'code-index-tree-'));
    dir = join(root, 'node_modules', '.code-index');
    const src = join(root, 'packages', 'lib', 'src');
    await mkdir(src, { recursive: true });
    await writeFile(
      join(root, 'packages', 'lib', 'package.json'),
      JSON.stringify({
        name: '@fixture/lib',
        exports: {
          '.': { source: './src/index.ts' },
          './Thing': { source: './src/Obj.ts' },
          './package.json': './package.json',
        },
      }),
    );
    await writeFile(
      join(src, 'index.ts'),
      [
        "export * as Obj from './Obj.ts';",
        "export * from './extra.ts';",
        "export * from './barrel.ts';",
        "export { thing } from './named.ts';",
        "export { hidden as Surfaced } from './named.ts';",
        "export { Box } from './Box.ts';",
        '',
      ].join('\n'),
    );
    await writeFile(
      join(src, 'Obj.ts'),
      [
        '/** Makes one. */',
        'export const make = () => {',
        '  return 1;',
        '};',
        '',
        'export interface Any {}',
        'const internal = 2;',
        '',
      ].join('\n'),
    );
    // Its default export is its own: `export *` from index.ts does not carry it.
    await writeFile(
      join(src, 'extra.ts'),
      'export const extra = 1;\nexport  default class Extra {}\nconst helper = 0;\n',
    );
    // Its default is a re-export alias, which `export *` from index.ts does not carry either.
    await writeFile(join(src, 'barrel.ts'), "export { thing as default } from './named.ts';\n");
    await writeFile(join(src, 'named.ts'), 'export const thing = 1;\nexport const hidden = 2;\n');
    // One name, two declarations: a reader means them together.
    await writeFile(
      join(src, 'Db.ts'),
      [
        '/** Reads. */',
        'export interface Db {',
        '  get(): number;',
        '}',
        '',
        '/** The service. */',
        'export const Db = 1;',
        '',
      ].join('\n'),
    );
    // A class whose members the tree lists under it.
    await writeFile(
      join(src, 'Box.ts'),
      [
        'export class Box {',
        '  /** How wide it is. */',
        '  readonly width = 1;',
        '  grow(by: number): Box {',
        '    return this;',
        '  }',
        '}',
        '',
      ].join('\n'),
    );
    // A user of Box in its signature, and of `thing` in its body through the package's barrel.
    await writeFile(
      join(src, 'measure.ts'),
      [
        "import { pipe } from 'effect/Function';",
        '',
        "import { Box } from './Box.ts';",
        "import { thing } from './index.ts';",
        '',
        'const area = 0;',
        '',
        'export const measure = (box: Box): number => pipe(box.width + thing + area, (sum) => sum);',
        '',
      ].join('\n'),
    );
    // A story module and a test file: kept out of src, each listed under a group of the package's own.
    await writeFile(
      join(src, 'Box.stories.ts'),
      [
        "import { Box } from './Box.ts';",
        '',
        "export default { title: 'lib/Box', component: Box };",
        '',
        'export const Default = {};',
        'export const Wide = {};',
        '',
      ].join('\n'),
    );
    await writeFile(
      join(src, 'Box.test.ts'),
      [
        "import { describe, expect, test } from 'vitest';",
        "import { Box } from './index.ts';",
        "import { measure } from './measure.ts';",
        '',
        "describe('Box', () => {",
        "  test('grows', () => {",
        '    expect(1).toBe(1);',
        '  });',
        "  test('measures', () => {",
        '    expect(measure(new Box())).toBe(0);',
        '  });',
        '});',
        '',
      ].join('\n'),
    );
    // An app publishes nothing, and its service sits where no entry reaches; the tree shows both through `src`.
    await mkdir(join(root, 'packages', 'app', 'src', 'services'), { recursive: true });
    await writeFile(join(root, 'packages', 'app', 'package.json'), JSON.stringify({ name: '@fixture/app' }));
    await writeFile(join(root, 'packages', 'app', 'src', 'main.ts'), 'export const run = () => 1;\n');
    await writeFile(join(root, 'packages', 'app', 'src', 'main.test.ts'), 'export const check = 1;\n');
    await writeFile(
      join(root, 'packages', 'app', 'src', 'services', 'Sandbox.ts'),
      'export class SandboxService {}\nconst secret = 1;\n',
    );
    // A route segment, the kind of folder name a path filter of word characters would refuse.
    await mkdir(join(root, 'packages', 'app', 'src', 'routes', '[id]'), { recursive: true });
    await writeFile(join(root, 'packages', 'app', 'src', 'routes', '[id]', 'page.ts'), 'export const page = 1;\n');
    // A library the index leaves out, read only when a card asks for one of its declarations.
    await writeFile(join(root, '.gitignore'), 'node_modules\n');
    await mkdir(join(root, 'node_modules', 'effect', 'dist'), { recursive: true });
    await writeFile(
      join(root, 'node_modules', 'effect', 'package.json'),
      JSON.stringify({ name: 'effect', version: '3.0.0', exports: { './*': { types: './dist/*.d.ts' } } }),
    );
    await writeFile(
      join(root, 'node_modules', 'effect', 'dist', 'Function.d.ts'),
      '\n/** Pipes a value. */\nexport declare function pipe<A>(a: A): A;\n',
    );
    // Prose and specs sit beside the code: at the root, in a package, in its `docs/`, and in its `src`.
    await writeFile(join(root, 'README.md'), '# Fixture\n');
    await writeFile(join(root, 'packages', 'app', 'README.md'), '# App\n');
    await writeFile(join(root, 'packages', 'app', 'CHANGES.md'), '# Changes\n');
    await writeFile(
      join(root, 'packages', 'app', 'PLUGIN.mdl'),
      [
        '---',
        'id: org.fixture.app',
        '---',
        '',
        '# App',
        '',
        '```mdl',
        'feature F1: Run the app',
        '  req F1.1: run returns one',
        '',
        'feature F2: Sandbox',
        '```',
        '',
      ].join('\n'),
    );
    await mkdir(join(root, 'packages', 'app', 'docs'), { recursive: true });
    await writeFile(join(root, 'packages', 'app', 'docs', 'GUIDE.md'), '# Guide\n');
    await writeFile(join(root, 'packages', 'app', 'src', 'services', 'NOTES.md'), '# Notes\n');
    await git(root, 'init', '--quiet');
    await git(root, 'remote', 'add', 'origin', 'git@github.com:fixture/repo.git');
    // The bundled rules derive `publishedBy` and `packagePublic`, which the tree and search read.
    await EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Reasoner.load(Reasoner.BUNDLED_DIR), (reasoners) =>
            Indexer.run({ root, workers: 1, reasoners }),
          ),
          Store.layer(dir),
        ),
      ),
    );
  }, 120_000);

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const withTree = <A, E>(body: (tree: Effect.Success<ReturnType<typeof Tree.make>>) => Effect.Effect<A, E>) =>
    EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (store) => Effect.flatMap(Tree.make(store, root), body)),
          Store.layer(dir),
        ),
      ),
    );

  const withSearch = <A, E>(body: (search: Effect.Success<ReturnType<typeof Search.make>>) => Effect.Effect<A, E>) =>
    EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (store) => Effect.flatMap(Search.make(store), body)),
          Store.layer(dir),
        ),
      ),
    );

  const appFile = (path: string) => Ontology.fileIri(`packages/app/src/${path}`).value;
  const appSymbol = (path: string, name: string) => Ontology.symbolIri(`packages/app/src/${path}`, name).value;

  const childrenOf = (id: string) =>
    withTree((tree) => tree.children([id])).then(([result]) => result.children.map((node) => node.label));

  test('the root holds the GitHub repository, and directories lead to the package', async ({ expect }) => {
    expect(await childrenOf(Protocol.TREE_ROOT)).toEqual(['fixture/repo']);
    expect(await childrenOf('repo:fixture/repo')).toEqual(['packages', 'README.md']);
    const [packages] = await withTree((tree) => tree.children(['dir:packages']));
    const [repo] = await withTree((tree) => tree.children(['repo:fixture/repo']));
    // Only a directory of documents starts closed; one that leads to a package opens.
    expect(repo.children.find((node) => node.label === 'packages')?.docsOnly).toBeUndefined();
    expect(packages.children).toEqual([
      expect.objectContaining({ label: '@fixture/app', kind: 'package', detail: 'app' }),
      expect.objectContaining({ id: `pkg:${pkg}`, label: '@fixture/lib', kind: 'package', detail: 'lib' }),
    ]);
  });

  test('READMEs, Markdown and specs are listed where they sit, a README first, and a spec opens onto its blocks', async ({
    expect,
  }) => {
    const app = Ontology.packageIri('@fixture/app').value;
    const [appChildren] = await withTree((tree) => tree.children([`pkg:${app}`]));
    expect(appChildren.children.map((node) => [node.label, node.kind, node.branch])).toEqual([
      ['src', 'folder', true],
      ['docs', 'dir', true],
      ['README.md', 'file', false],
      ['PLUGIN.mdl', 'file', true],
      ['CHANGES.md', 'file', false],
    ]);
    expect(appChildren.children.find((node) => node.label === 'docs')?.docsOnly).toBe(true);
    expect(await childrenOf('dir:packages/app/docs')).toEqual(['GUIDE.md']);
    expect(await childrenOf('src:packages/app/src/services')).toEqual(['Sandbox.ts', 'NOTES.md']);

    const spec = appChildren.children.find((node) => node.label === 'PLUGIN.mdl');
    const [blocks] = await withTree((tree) => tree.children([spec?.id ?? '']));
    expect(blocks.children.map((node) => [node.label, node.branch, node.detail])).toEqual([
      ['feature F1: Run the app', true, 'block'],
      ['feature F2: Sandbox', false, 'block'],
    ]);
    const [nested] = await withTree((tree) => tree.children([blocks.children[0].id]));
    expect(nested.children.map((node) => node.label)).toEqual(['req F1.1: run returns one']);

    const card = await withTree((tree) => tree.source(blocks.children[0].id));
    expect(card).toMatchObject({ subtitle: 'block', path: 'packages/app/PLUGIN.mdl', line: 8 });
    expect(card?.code).toBe('feature F1: Run the app\n  req F1.1: run returns one');
    const readme = appChildren.children.find((node) => node.label === 'README.md');
    expect(await withTree((tree) => tree.source(readme?.id ?? ''))).toMatchObject({
      subtitle: 'markdown',
      code: '# App\n',
    });
  });

  test("a package's entries are named as module files, the root one first and marked, then its src and suites", async ({
    expect,
  }) => {
    const [entries] = await withTree((tree) => tree.children([`pkg:${pkg}`]));
    expect(entries.children.map((node) => [node.label, node.kind, node.detail])).toEqual([
      ['./index.ts', 'entry', '<root>'],
      ['./Obj.ts', 'entry', undefined],
      ['src', 'folder', undefined],
      ['Stories', 'folder', 'stories'],
      ['Tests', 'folder', 'tests'],
    ]);
  });

  test("in src, a package's entry is the same row as under the package, and any other file reads as a file", async ({
    expect,
  }) => {
    const [entries] = await withTree((tree) => tree.children([`pkg:${pkg}`]));
    const [src] = await withTree((tree) => tree.children(['src:packages/lib/src']));
    const index = src.children.find((node) => node.id === `mod:${file('index.ts')}`);
    expect(index).toEqual(entries.children.find((node) => node.id === index?.id));
    expect(src.children.find((node) => node.id === `mod:${file('Obj.ts')}`)).toMatchObject({
      label: './Obj.ts',
      kind: 'entry',
    });
    expect(src.children.find((node) => node.id === `mod:${file('Box.ts')}`)).toMatchObject({
      label: 'Box.ts',
      kind: 'file',
    });
  });

  test("a package's src is a file tree of its modules, folders first and tests left out", async ({ expect }) => {
    const app = Ontology.packageIri('@fixture/app').value;
    expect((await childrenOf(`pkg:${app}`)).slice(0, 1)).toEqual(['src']);
    const [src] = await withTree((tree) => tree.children(['src:packages/app/src']));
    expect(src.children.map((node) => [node.label, node.kind])).toEqual([
      ['routes', 'folder'],
      ['services', 'folder'],
      ['main.ts', 'file'],
    ]);
    expect(await childrenOf('src:packages/app/src/services')).toEqual(['Sandbox.ts', 'NOTES.md']);
    expect(await childrenOf(`mod:${appFile('services/Sandbox.ts')}`)).toEqual(['SandboxService', 'secret']);
    expect(await childrenOf('src:packages/app/src/routes')).toEqual(['[id]']);
    expect(await childrenOf('src:packages/app/src/routes/[id]')).toEqual(['page.ts']);
  });

  test('an entry lists its exports, splicing in a bare export * but not a named re-export source', async ({
    expect,
  }) => {
    const [entry] = await withTree((tree) => tree.children([`mod:${file('index.ts')}`]));
    expect(entry.children.map((node) => [node.label, node.kind])).toEqual([
      ['Box', 'symbol'],
      ['Obj', 'namespace'],
      ['extra', 'symbol'],
      ['Surfaced', 'symbol'],
      ['thing', 'symbol'],
    ]);
    // The module that declares a default export still lists it.
    expect(await childrenOf(`mod:${file('extra.ts')}`)).toContain('Extra');
    expect(await childrenOf(`mod:${file('barrel.ts')}`)).toContain('default');
  });

  test("a namespace's children are its module's exports, each labelled by what it is", async ({ expect }) => {
    const [obj] = await withTree((tree) => tree.children([`sym:${symbol('index.ts', 'Obj')}`]));
    // `make` is declared `const` but holds a function, so it is one; `Any` is the interface it is declared as.
    expect(obj.children.map((node) => [node.label, node.detail])).toEqual([
      ['Any', 'interface'],
      ['make', 'function'],
    ]);
  });

  test('a module lists its exports first, then what it keeps to itself, marked; neither export * nor a namespace carries the latter', async ({
    expect,
  }) => {
    const [module] = await withTree((tree) => tree.children([`mod:${file('Obj.ts')}`]));
    expect(module.children.map((node) => [node.label, node.exported])).toEqual([
      ['Any', undefined],
      ['make', undefined],
      ['internal', false],
    ]);
    const [obj] = await withTree((tree) => tree.children([`sym:${symbol('index.ts', 'Obj')}`]));
    expect(obj.children.map((node) => node.label)).not.toContain('internal');
    const [entry] = await withTree((tree) => tree.children([`mod:${file('index.ts')}`]));
    expect(entry.children.map((node) => node.label)).not.toContain('helper');
    expect((await childrenOf(`mod:${file('extra.ts')}`)).at(-1)).toBe('helper');
  });

  test('several ids resolve in one call, an unknown one to no children', async ({ expect }) => {
    const results = await withTree((tree) => tree.children(['dir:packages', 'sym:bogus', `pkg:${pkg}`]));
    expect(results.map((result) => [result.id, result.children.length])).toEqual([
      ['dir:packages', 2],
      ['sym:bogus', 0],
      [`pkg:${pkg}`, 5],
    ]);
  });

  test('locate places a symbol under the entry that exposes it', async ({ expect }) => {
    const above = ['repo:fixture/repo', 'dir:packages', `pkg:${pkg}`];
    expect(await withTree((tree) => tree.locate(`sym:${symbol('Obj.ts', 'make')}`))).toEqual([
      ...above,
      `mod:${file('Obj.ts')}`,
      `sym:${symbol('Obj.ts', 'make')}`,
    ]);
    // Exported but reached by no entry: its place is its module in `src`.
    expect(await withTree((tree) => tree.locate(`sym:${symbol('named.ts', 'hidden')}`))).toEqual([
      ...above,
      'src:packages/lib/src',
      `mod:${file('named.ts')}`,
      `sym:${symbol('named.ts', 'hidden')}`,
    ]);
  });

  test('locate reaches a service no entry exposes, and stops at the module for what it does not export', async ({
    expect,
  }) => {
    const app = Ontology.packageIri('@fixture/app').value;
    const module = `mod:${appFile('services/Sandbox.ts')}`;
    const above = [
      'repo:fixture/repo',
      'dir:packages',
      `pkg:${app}`,
      'src:packages/app/src',
      'src:packages/app/src/services',
    ];
    expect(await withTree((tree) => tree.locate(`sym:${appSymbol('services/Sandbox.ts', 'SandboxService')}`))).toEqual([
      ...above,
      module,
      `sym:${appSymbol('services/Sandbox.ts', 'SandboxService')}`,
    ]);
    // What the module keeps to itself is a row under it too.
    expect(await withTree((tree) => tree.locate(`sym:${appSymbol('services/Sandbox.ts', 'secret')}`))).toEqual([
      ...above,
      module,
      `sym:${appSymbol('services/Sandbox.ts', 'secret')}`,
    ]);
    expect(await withTree((tree) => tree.locate('sym:bogus'))).toBeUndefined();
  });

  test('search finds what no entry exports, by declaration or by file name', async ({ expect }) => {
    const hits = await withSearch((search) => search.search('sandbox'));
    expect(hits.map((hit) => [hit.node.label, hit.node.kind])).toEqual([
      ['Sandbox.ts', 'file'],
      ['SandboxService', 'symbol'],
    ]);
  });

  test('search finds a name a renaming re-export introduces, and labels a namespace member Module.Noun', async ({
    expect,
  }) => {
    const [surfaced] = await withSearch((search) => search.search('surfaced'));
    expect(surfaced?.node).toMatchObject({ label: 'Surfaced', kind: 'symbol' });
    expect(surfaced?.description).toBe('@fixture/lib');
    const [make] = await withSearch((search) => search.search('make'));
    expect(make?.node.label).toBe('Obj.make');
  });

  test('search ranks an exact name first, and published declarations ahead of internal ones', async ({ expect }) => {
    const hits = await withSearch((search) => search.search('make'));
    // `export const make = () => …` is labelled by what it is, a function.
    expect(hits[0]?.node).toMatchObject({ label: 'Obj.make', kind: 'symbol', detail: 'function' });
    // Both contain `n` mid-name, so they share a tier: the published `thing` goes ahead of the internal `hidden`.
    const labels = (await withSearch((search) => search.search('n'))).map((hit) => hit.node.label);
    expect(labels).toContain('hidden');
    expect(labels.indexOf('thing')).toBeLessThan(labels.indexOf('hidden'));
  });

  test("a symbol's source is its declaration with the comment above it, and its signature without the body", async ({
    expect,
  }) => {
    const source = await withTree((tree) => tree.source(`sym:${symbol('Obj.ts', 'make')}`));
    expect(source).toMatchObject({
      path: 'packages/lib/src/Obj.ts',
      line: 1,
      code: '/** Makes one. */\nexport const make = () => {\n  return 1;\n};',
      signature: '/** Makes one. */\nexport const make = () => { /*...*/ };',
      truncated: false,
    });
    expect(await withTree((tree) => tree.source('dir:packages'))).toBeUndefined();
  });

  test("a module that only forwards another shows the other's code; a barrel over several shows its own", async ({
    expect,
  }) => {
    const forwarded = await withTree((tree) => tree.source(`mod:${file('barrel.ts')}`));
    expect(forwarded).toMatchObject({ path: 'packages/lib/src/named.ts', title: 'named.ts', subtitle: 'module' });
    expect(forwarded?.code).toBe('export const thing = 1;\nexport const hidden = 2;\n');
    expect(await withTree((tree) => tree.source(`mod:${file('index.ts')}`))).toMatchObject({
      path: 'packages/lib/src/index.ts',
    });
    expect(Tree.isBarrel('a.ts', "export * from './b.ts';\nexport { c } from './c.ts';")).toBe(true);
    expect(Tree.isBarrel('a.ts', "export * from './b.ts';\nexport const own = 1;")).toBe(false);
    expect(Tree.isBarrel('a.ts', '')).toBe(false);
  });

  test('a class opens onto its members, each with its own source, signature and place in the tree', async ({
    expect,
  }) => {
    const [module] = await withTree((tree) => tree.children([`mod:${file('Box.ts')}`]));
    expect(module.children).toEqual([expect.objectContaining({ label: 'Box', branch: true })]);
    const [box] = await withTree((tree) => tree.children([`sym:${symbol('Box.ts', 'Box')}`]));
    expect(box.children.map((node) => [node.label, node.kind, node.detail])).toEqual([
      ['width', 'member', 'property'],
      ['grow', 'member', 'method'],
    ]);
    const grow = box.children[1].id;
    expect(await withTree((tree) => tree.source(grow))).toMatchObject({
      title: 'Box.grow',
      line: 4,
      code: 'grow(by: number): Box {\n  return this;\n}',
      signature: 'grow(by: number): Box { … }',
    });
    // The member's own doc comment comes with it, in both forms, aligned with the member and dedented.
    expect(await withTree((tree) => tree.source(box.children[0].id))).toMatchObject({
      code: '/** How wide it is. */\nreadonly width = 1;',
      signature: '/** How wide it is. */\nreadonly width = 1',
    });
    expect((await withTree((tree) => tree.locate(grow)))?.slice(-3)).toEqual([
      `mod:${file('Box.ts')}`,
      `sym:${symbol('Box.ts', 'Box')}`,
      grow,
    ]);
  });

  test('a name declared as an interface and a const is one row, and its card shows both', async ({ expect }) => {
    const [module] = await withTree((tree) => tree.children([`mod:${file('Db.ts')}`]));
    expect(module.children.map((node) => [node.label, node.detail])).toEqual([['Db', 'variable']]);
    const source = await withTree((tree) => tree.source(`sym:${symbol('Db.ts', 'Db')}`));
    expect(source).toMatchObject({
      title: 'Db',
      subtitle: 'interface + variable',
      line: 1,
      code: '/** Reads. */\nexport interface Db {\n  get(): number;\n}\n\n/** The service. */\nexport const Db = 1;',
    });
    expect(source?.signature).toContain('export interface Db');
    expect(source?.signature).toContain('/** The service. */\nexport const Db = 1');
  });

  test("a card's relations: what a declaration uses, and who uses it, each through a barrel too", async ({
    expect,
  }) => {
    const summary = (relations: readonly Protocol.Relation[] | undefined) =>
      relations?.map(({ node, via, path }) => [node.id, node.label, node.detail, via, path]);
    const measure = await withTree((tree) => tree.relations(`sym:${symbol('measure.ts', 'measure')}`));
    expect(summary(measure?.dependencies)).toEqual([
      [`sym:${symbol('Box.ts', 'Box')}`, 'Box', 'class', 'api', 'packages/lib/src/Box.ts'],
      [`sym:${symbol('named.ts', 'thing')}`, 'thing', 'variable', 'impl', 'packages/lib/src/named.ts'],
      // A private declaration sorts after every exported one, though its name sorts first.
      [`sym:${symbol('measure.ts', 'area')}`, 'area', 'variable', 'impl', 'packages/lib/src/measure.ts'],
      // A package outside the index is listed last, by the name it is imported as, with the file that imports it.
      [
        `ext:${Ontology.MODULE_BASE}effect/Function#pipe|packages/lib/src/measure.ts`,
        'pipe',
        undefined,
        'impl',
        'effect/Function',
      ],
    ]);
    // Its card is the library's own declaration, read from the package's types in node_modules.
    const pipe = await withTree((tree) => tree.source(measure?.dependencies.at(-1)?.node.id ?? ''));
    expect(pipe).toMatchObject({
      title: 'pipe',
      subtitle: 'function',
      packageName: 'effect@3.0.0',
      path: 'node_modules/effect/dist/Function.d.ts',
      line: 2,
      code: '/** Pipes a value. */\nexport declare function pipe<A>(a: A): A;',
    });
    expect(measure?.dependencies.at(-2)?.node.exported).toBe(false);
    // A test is no declaration, but it is a reader: it follows the declarations that use this one.
    expect(summary(measure?.dependants)).toEqual([
      [`tst:${file('Box.test.ts')}|0.1`, 'measures', 'test', 'impl', 'packages/lib/src/Box.test.ts'],
    ]);
    // The barrel's re-export of `thing` reaches it; it does not use it.
    const thing = await withTree((tree) => tree.relations(`sym:${symbol('named.ts', 'thing')}`));
    expect(summary(thing?.dependants)).toEqual([
      [`sym:${symbol('measure.ts', 'measure')}`, 'measure', 'function', 'impl', 'packages/lib/src/measure.ts'],
    ]);
    // A member's relations are its owner's; Box's own method returning Box is no relation to itself. Its
    // story module's meta names it as the component its stories show.
    const grow = await withTree((tree) => tree.relations(`mem:${symbol('Box.ts', 'Box')}|grow:method`));
    expect(summary(grow?.dependants)?.map(([id]) => id)).toEqual([
      `sym:${symbol('Box.stories.ts', 'default')}`,
      `sym:${symbol('measure.ts', 'measure')}`,
      // Named through the barrel, as the test imports it.
      `tst:${file('Box.test.ts')}|0.1`,
    ]);
    expect(await withTree((tree) => tree.relations(`mod:${file('Box.ts')}`))).toBeUndefined();

    // A comparison's declaration and member read the index's: the same relations as the tree's own card.
    const changed = Changes.indexIdOf('chg:sym:packages/lib/src/measure.ts|measure');
    expect(changed).toBe(`sym:${symbol('measure.ts', 'measure')}`);
    expect(await withTree((tree) => tree.relations(changed ?? ''))).toEqual(measure);
    expect(Changes.indexIdOf('chg:mem:packages/lib/src/Box.ts|Box|grow:method')).toBe(
      `mem:${symbol('Box.ts', 'Box')}|grow:method`,
    );
    expect(Changes.indexIdOf('chg:file:packages/lib/src/Box.ts')).toBeUndefined();

    // A test uses what its body names, through the barrel too; its file uses what any of its tests do.
    const testFile = file('Box.test.ts');
    const usesOf = async (id: string) =>
      (await withTree((tree) => tree.relations(id)))?.dependencies.map(({ node }) => node.id);
    expect(await usesOf(`tst:${testFile}|0.1`)).toEqual([
      `sym:${symbol('Box.ts', 'Box')}`,
      `sym:${symbol('measure.ts', 'measure')}`,
      `ext:${Ontology.MODULE_BASE}vitest#expect|packages/lib/src/Box.test.ts`,
    ]);
    // The runner's `expect` is a package export outside the index; `describe` and `test` declare, and use nothing.
    expect(await usesOf(`tst:${testFile}|0.0`)).toEqual([
      `ext:${Ontology.MODULE_BASE}vitest#expect|packages/lib/src/Box.test.ts`,
    ]);
    expect(await usesOf(`tsf:${testFile}`)).toEqual(await usesOf(`tst:${testFile}|0.1`));
    expect(await withTree((tree) => tree.relations(`tst:${testFile}|9`))).toBeUndefined();
  });

  test("a package's stories and tests sit in groups beside src, down to each story and each test", async ({
    expect,
  }) => {
    const [lib] = await withTree((tree) => tree.children([`pkg:${pkg}`]));
    expect(lib.children.map((node) => node.label).slice(-3)).toEqual(['src', 'Stories', 'Tests']);
    expect(await childrenOf('src:packages/lib/src')).not.toContain('Box.stories.ts');

    const [stories] = await withTree((tree) => tree.children([`stories:${pkg}`]));
    expect(stories.children.map((node) => [node.id, node.label, node.detail])).toEqual([
      [`stf:${file('Box.stories.ts')}`, 'src/Box.stories.ts', 'lib/Box'],
    ]);
    const [module] = await withTree((tree) => tree.children([`stf:${file('Box.stories.ts')}`]));
    expect(module.children.map((node) => [node.id, node.label, node.detail])).toEqual([
      [`sym:${symbol('Box.stories.ts', 'Default')}`, 'Default', 'story'],
      [`sym:${symbol('Box.stories.ts', 'Wide')}`, 'Wide', 'story'],
    ]);

    const [tests] = await withTree((tree) => tree.children([`tests:${pkg}`]));
    expect(tests.children.map((node) => node.label)).toEqual(['src/Box.test.ts']);
    const testFile = file('Box.test.ts');
    expect(await childrenOf(`tsf:${testFile}`)).toEqual(['Box']);
    const [group] = await withTree((tree) => tree.children([`tst:${testFile}|0`]));
    expect(group.children.map((node) => [node.id, node.label, node.detail, node.branch])).toEqual([
      [`tst:${testFile}|0.0`, 'grows', 'test', false],
      [`tst:${testFile}|0.1`, 'measures', 'test', false],
    ]);
    const source = await withTree((tree) => tree.source(`tst:${testFile}|0.0`));
    expect(source).toMatchObject({ title: 'grows', subtitle: 'test', line: 6, path: 'packages/lib/src/Box.test.ts' });
    expect(source?.code).toBe("test('grows', () => {\n  expect(1).toBe(1);\n});");
    expect(await withTree((tree) => tree.source(`tst:${testFile}|7`))).toBeUndefined();
  });

  test('a class re-exported by name opens onto the members of its declaration', async ({ expect }) => {
    const [entry] = await withTree((tree) => tree.children([`mod:${file('index.ts')}`]));
    expect(entry.children.find((node) => node.label === 'Box')).toMatchObject({ branch: true, detail: 'class' });
    const [box] = await withTree((tree) => tree.children([`sym:${symbol('index.ts', 'Box')}`]));
    expect(box.children.map((node) => node.label)).toEqual(['width', 'grow']);
    // The members belong to the declaration, so each one's source is read from Box.ts.
    expect(await withTree((tree) => tree.source(box.children[1].id))).toMatchObject({ title: 'Box.grow', line: 4 });
  });
});

describe('semanticKind', () => {
  test('a class that extends an error is an error; any other class is a class', ({ expect }) => {
    const kindOf = (snippet: string) => Tree.semanticKind({ kind: 'class', snippet });
    expect(
      [
        "export class IssuesError extends Data.TaggedError('code-index/IssuesError')<{ readonly message: string }> {}",
        "export class NotFound extends Schema.TaggedError<NotFound>()('NotFound', {}) {}",
        "export class Invalid extends BaseError.extend('Invalid', 'An invalid input.') {}",
        'export class Plain extends Error {}',
        'class Narrower<T> extends IssuesError {}',
      ].map(kindOf),
    ).toEqual(['error', 'error', 'error', 'error', 'error']);
    expect(
      [
        'export class Box {}',
        'export class Store extends Context.Service<Store, Api>()("Store") {}',
        'export class ErrorList extends Array<string> {}',
      ].map(kindOf),
    ).toEqual(['class', 'class', 'class']);
  });
});

describe('semanticKind for components', () => {
  test('a PascalCase function, wrapped function or Component class in a JSX file is a component', ({ expect }) => {
    const kindOf = (kind: string, snippet: string, path = 'src/components/Panel.tsx') =>
      Tree.semanticKind({ kind, snippet, path });
    expect([
      kindOf('variable', 'export const Panel = ({ title }: PanelProps) => { /*...*/ };'),
      kindOf('function', 'export function Panel(props: PanelProps) { /*...*/ }'),
      kindOf('variable', 'export const Panel = forwardRef<HTMLDivElement, PanelProps>((props, ref) => { /*...*/ });'),
      kindOf('variable', 'export const Panel = memo(function Panel() { /*...*/ });'),
      kindOf('class', 'export class Panel extends React.Component<PanelProps> { /*...*/ }'),
      kindOf('variable', 'const Row: Component<RowProps> = (props) => <div />;', 'src/Row.jsx'),
    ]).toEqual(['component', 'component', 'component', 'component', 'component', 'component']);
    expect([
      // A hook, a helper and a constant are no components, nor is a PascalCase function outside a JSX file.
      kindOf('variable', 'export const usePanel = () => { /*...*/ };'),
      kindOf('variable', 'export const PANEL_WIDTH = 240;'),
      kindOf('variable', 'export const Theme = { dark: true };'),
      kindOf('variable', 'export const Panel = (props: PanelProps) => { /*...*/ };', 'src/Panel.ts'),
      kindOf('class', 'export class PanelError extends Error {}'),
    ]).toEqual(['function', 'variable', 'variable', 'function', 'error']);
    expect(Tree.pathOfSymbol('https://dxos.org/deus/file/src/a%20b.tsx#Panel')).toBe('src/a b.tsx');
  });
});

describe('isFunctionInitializer', () => {
  test('a value is a function when its initializer is one, whatever its parameters and return type hold', ({
    expect,
  }) => {
    const functions = [
      // A default parameter calls a function: its parentheses do not end the parameter list.
      'export const open = (dir: string = defaultDir()): Effect.Effect<Api, IssuesError, Scope.Scope> =>',
      'export const formatId = (number: number): string => `${PREFIX}${number}`;',
      'export const t = (f: (x: number) => void): Promise<() => void> => f;',
      'export const u = <T extends (a: string) => void>(f: T) => f;',
      'export const f = async <T,>(x: T) => x;',
      'export const g = function* () {}',
      'export const id = x => x;',
      'export const m: (x: number) => number = (x) => x;',
    ];
    const values = [
      'export const v = { a: 1 };',
      'export const w = a == b;',
      'export const k: Map<string, (x: number) => void> = new Map();',
      'export const n = (1 + 2) * 3;',
    ];
    expect(functions.filter((snippet) => !Tree.isFunctionInitializer(snippet))).toEqual([]);
    expect(values.filter(Tree.isFunctionInitializer)).toEqual([]);
    expect(Tree.semanticKind({ kind: 'variable', snippet: functions[0] })).toBe('function');
  });
});
