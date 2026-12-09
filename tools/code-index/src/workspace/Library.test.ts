//
// Copyright 2026 DXOS.org
//

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Library from './Library.ts';

describe('Library', () => {
  let root: string;

  const write = async (path: string, text: string) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'code-index-library-'));
    // A scoped package whose root and subpaths are mapped by conditions, as real packages map them.
    await write(
      'node_modules/@lib/kit/package.json',
      JSON.stringify({
        name: '@lib/kit',
        version: '1.2.3',
        exports: {
          '.': { types: './dist/index.d.ts', default: './dist/index.js' },
          './*': { import: './dist/*.js' },
        },
      }),
    );
    await write(
      'node_modules/@lib/kit/dist/index.d.ts',
      [
        "export * as Shape from './Shape.js';",
        "export { make as create } from './make.js';",
        "export * from './extra.js';",
        'declare const hidden: number;',
        'export { hidden as visible };',
        '',
      ].join('\n'),
    );
    await write(
      'node_modules/@lib/kit/dist/Shape.d.ts',
      [
        '/** A shape. */',
        'export interface Struct {',
        '  readonly size: number;',
        '}',
        '/** Makes a shape. */',
        'export declare function Struct(size: number): Struct;',
        'export declare namespace Struct {',
        '  /** What a shape holds. */',
        '  type Fields = Record<string, number>;',
        '}',
        '',
      ].join('\n'),
    );
    await write('node_modules/@lib/kit/dist/make.d.ts', 'export declare const make: () => number;\n');
    await write('node_modules/@lib/kit/dist/extra.d.ts', 'export type Extra = string;\n');
    // A package without types of its own, typed by `@types`.
    await write('node_modules/plain/package.json', JSON.stringify({ name: 'plain', main: 'index.js' }));
    await write(
      'node_modules/@types/plain/package.json',
      JSON.stringify({ name: '@types/plain', types: 'index.d.ts' }),
    );
    await write('node_modules/@types/plain/index.d.ts', 'export declare function run(): void;\n');
    await mkdir(join(root, 'packages', 'app', 'src'), { recursive: true });
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const find = (specifier: string, chain: readonly string[], from = join(root, 'packages', 'app', 'src')) =>
    EffectEx.runPromise(Library.find(specifier, chain, from)).then((found) =>
      found
        ? {
            file: Library.displayPath(root, found.file),
            kinds: found.spans.map((span) => span.kind),
            code: found.spans.map((span) => found.code.slice(span.start, span.end)),
            packageName: found.packageName,
          }
        : undefined,
    );

  test('a namespace export opens its module, and a member of it is found there with every declaration of its name', async ({
    expect,
  }) => {
    expect(await find('@lib/kit', ['Shape'])).toEqual({
      file: 'node_modules/@lib/kit/dist/Shape.d.ts',
      kinds: [],
      code: [],
      packageName: '@lib/kit@1.2.3',
    });
    expect(await find('@lib/kit', ['Shape', 'Struct'])).toMatchObject({
      file: 'node_modules/@lib/kit/dist/Shape.d.ts',
      kinds: ['interface', 'function', 'namespace'],
    });
    // A name inside a declared namespace is its own declaration, not the whole namespace.
    expect(await find('@lib/kit', ['Shape', 'Struct', 'Fields'])).toMatchObject({
      kinds: ['type'],
      code: ['type Fields = Record<string, number>;'],
    });
  });

  test('a renamed re-export, a star re-export and a local export list are followed', async ({ expect }) => {
    expect(await find('@lib/kit', ['create'])).toMatchObject({
      file: 'node_modules/@lib/kit/dist/make.d.ts',
      code: ['export declare const make: () => number;'],
    });
    expect(await find('@lib/kit', ['Extra'])).toMatchObject({ file: 'node_modules/@lib/kit/dist/extra.d.ts' });
    expect(await find('@lib/kit', ['visible'])).toMatchObject({ code: ['declare const hidden: number;'] });
    expect(await find('@lib/kit', ['missing'])).toBeUndefined();
  });

  test('a subpath pattern maps a runtime file to its types, and an untyped package is read from @types', async ({
    expect,
  }) => {
    expect(await find('@lib/kit/Shape', ['Struct'])).toMatchObject({ kinds: ['interface', 'function', 'namespace'] });
    expect(await find('plain', ['run'])).toMatchObject({ file: 'node_modules/@types/plain/index.d.ts' });
    expect(await find('absent', ['x'])).toBeUndefined();
  });

  test("effect's own Schema.Struct is found through its barrel", async ({ expect }) => {
    const found = await EffectEx.runPromise(Library.find('effect', ['Schema', 'Struct'], import.meta.dirname));
    expect(found?.file.endsWith('Schema.d.ts')).toBe(true);
    expect(found?.spans.map((span) => span.kind)).toEqual(expect.arrayContaining(['interface', 'function']));
    const type = await EffectEx.runPromise(Library.find('effect/Schema', ['Schema', 'Type'], import.meta.dirname));
    expect(type?.spans.map((span) => span.kind)).toEqual(['type']);
  });
});
