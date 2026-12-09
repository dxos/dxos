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
import * as References from './References.ts';
import * as Search from './Search.ts';

/**
 * Go to definition over a real index: a module that reaches declarations through a namespace import,
 * an aliased one, a barrel's named re-export and an external package.
 */
describe('References', () => {
  let root: string;
  let dir: string;

  const path = (name: string) => `packages/lib/src/${name}`;
  const symbol = (file: string, name: string) => `sym:${Ontology.symbolIri(path(file), name).value}`;
  const module = (file: string) => `mod:${Ontology.fileIri(path(file)).value}`;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'code-index-references-'));
    dir = join(root, 'node_modules', '.code-index');
    const src = join(root, 'packages', 'lib', 'src');
    await mkdir(src, { recursive: true });
    await writeFile(
      join(root, 'packages', 'lib', 'package.json'),
      JSON.stringify({ name: '@fixture/lib', exports: { '.': { source: './src/index.ts' } } }),
    );
    await writeFile(join(src, 'Tree.ts'), 'export const make = () => 1;\nexport const other = 2;\n');
    await writeFile(
      join(src, 'Box.ts'),
      [
        'export class Box {',
        '  static create(): Box {',
        '    return new Box();',
        '  }',
        '  grow(): void {}',
        '}',
        '',
        'export const makeBox = () => 1;',
        '',
      ].join('\n'),
    );
    await writeFile(join(src, 'index.ts'), "export * as Tree from './Tree.ts';\nexport { Box } from './Box.ts';\n");
    await writeFile(
      join(src, 'use.ts'),
      [
        "import * as Effect from 'effect/Effect';",
        '',
        "import { Box } from './index.ts';",
        "import * as Alias from './Tree.ts';",
        "import * as Tree from './Tree.ts';",
        '',
        'export const run = () => {',
        '  Box.create().grow();',
        '  Effect.succeed(1);',
        '  return Tree.make() + Alias.other;',
        '};',
        '',
      ].join('\n'),
    );
    // A declaration named like the external one, which a by-name guess would wrongly land on.
    await writeFile(join(src, 'succeed.ts'), 'export const succeed = 1;\n');
    await promisify(execFile)('git', ['init', '--quiet'], { cwd: root });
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

  const resolve = (from: string, name: string) =>
    EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.gen(function* () {
            const store = yield* Store.Store;
            const references = yield* References.make(store, root, yield* Search.make(store));
            return yield* references.resolve(from, name);
          }),
          Store.layer(dir),
        ),
      ),
    ).then((node) => node?.id);

  test('a namespace member resolves to its declaration, the namespace alone to its module', async ({ expect }) => {
    expect(await resolve(symbol('use.ts', 'run'), 'Tree.make')).toEqual(symbol('Tree.ts', 'make'));
    expect(await resolve(symbol('use.ts', 'run'), 'Tree')).toEqual(module('Tree.ts'));
  });

  test('a namespace imported under another name resolves through the import statement', async ({ expect }) => {
    expect(await resolve(symbol('use.ts', 'run'), 'Alias.other')).toEqual(symbol('Tree.ts', 'other'));
  });

  test("a barrel's named re-export resolves to the declaration, and a static member below it", async ({ expect }) => {
    expect(await resolve(symbol('use.ts', 'run'), 'Box')).toEqual(symbol('Box.ts', 'Box'));
    expect(await resolve(symbol('use.ts', 'run'), 'Box.create')).toEqual(
      `mem:${Ontology.symbolIri(path('Box.ts'), 'Box').value}|static create`,
    );
  });

  test("an external name resolves to the library's export, not to a declaration that shares it", async ({ expect }) => {
    expect(await resolve(symbol('use.ts', 'run'), 'Effect.succeed')).toEqual(
      `ext:${Ontology.moduleIri('effect/Effect').value}#succeed|packages/lib/src/use.ts`,
    );
  });

  test('a module card and a comparison card resolve through the file', async ({ expect }) => {
    expect(await resolve(module('use.ts'), 'Tree.make')).toEqual(symbol('Tree.ts', 'make'));
    expect(await resolve(`chg:file:${path('use.ts')}`, 'Tree.make')).toEqual(symbol('Tree.ts', 'make'));
  });

  test('a name the card does not reach falls back to an exact match by name', async ({ expect }) => {
    expect(await resolve(symbol('use.ts', 'run'), 'makeBox')).toEqual(symbol('Box.ts', 'makeBox'));
    expect(await resolve(symbol('use.ts', 'run'), 'nowhere')).toBeUndefined();
  });
});
