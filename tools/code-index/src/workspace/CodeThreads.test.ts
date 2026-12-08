//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Ontology from '../Ontology.ts';
import * as Store from '../Store.ts';
import * as CodeThreads from './CodeThreads.ts';

const PATH = 'packages/lib/src/Box.ts';
const deus = (term: string) => `<${Ontology.PREFIX}${term}>`;
const file = Ontology.fileIri(PATH).value;
const symbol = (name: string) => Ontology.symbolIri(PATH, name).value;

/** The facts the indexer records for a declaration's lines. */
const declaration = (name: string, kind: string, line: number, endLine: number) =>
  [
    `<${file}> ${deus('declares')} <${symbol(name)}> .`,
    `<${symbol(name)}> ${deus('line')} ${line} ; ${deus('endLine')} ${endLine} ; ${deus('kind')} "${kind}" .`,
  ].join('\n');

const CODE = [
  'export class Box {',
  '  width = 1;',
  '',
  '  add(object: Obj): void {',
  '    this.items.push(object);',
  '  }',
  '}',
];

describe('CodeThreads', () => {
  let root: string;
  let before: string;
  let after: string;

  const load = (dir: string, facts: string) =>
    EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (store) => store.load(facts)),
          Store.layer(dir),
        ),
      ),
    );

  const withThreads = <A, E>(
    dir: string,
    body: (threads: ReturnType<typeof CodeThreads.make>) => Effect.Effect<A, E>,
  ) =>
    EffectEx.runPromise(
      Effect.scoped(
        Effect.provide(
          Effect.flatMap(Store.Store, (store) => body(CodeThreads.make(store, root))),
          Store.layer(dir),
        ),
      ),
    );

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'code-index-code-threads-'));
    before = await mkdtemp(join(tmpdir(), 'code-index-code-threads-before-'));
    after = await mkdtemp(join(tmpdir(), 'code-index-code-threads-after-'));
    await mkdir(join(root, 'packages/lib/src'), { recursive: true });
    await writeFile(join(root, PATH), CODE.join('\n'));
    await load(before, [declaration('Box', 'class', 1, 7), declaration('Box.add', 'method', 4, 6)].join('\n'));
    // The same file once two lines were added above the class.
    await load(after, [declaration('Box', 'class', 3, 9), declaration('Box.add', 'method', 6, 8)].join('\n'));
  });

  afterAll(async () => {
    await Promise.all([root, before, after].map((dir) => rm(dir, { recursive: true, force: true })));
  });

  test('a comment on a line is anchored to the smallest declaration around it', async ({ expect }) => {
    const thread = await withThreads(before, (threads) =>
      threads.start({ path: PATH, line: 5, text: 'Check for duplicates.' }),
    );
    expect(thread).toMatchObject({ id: 'T-1', path: PATH, line: 5, status: 'open' });
    expect(thread.messages.map((message) => message.text)).toEqual(['Check for duplicates.']);
  });

  test('the thread follows its line once lines above it are added', async ({ expect }) => {
    await writeFile(join(root, PATH), ['// Header.', '', ...CODE].join('\n'));
    const [thread] = await withThreads(after, (threads) => threads.list(PATH));
    expect(thread.line).toBe(7);
  });

  test('a comment needs a line of code', async ({ expect }) => {
    const error = await withThreads(before, (threads) =>
      Effect.flip(threads.start({ path: PATH, line: 99, text: 'Out of range.' })),
    );
    expect(error.message).toBe(`No line 99 in ${PATH}.`);
  });

  test('enclosing prefers a method to its class', ({ expect }) => {
    const box = { iri: 'box', line: 1, endLine: 7 };
    const add = { iri: 'add', line: 4, endLine: 6 };
    expect(CodeThreads.enclosing([box, add], 5)).toBe(add);
    expect(CodeThreads.enclosing([box, add], 2)).toBe(box);
    expect(CodeThreads.enclosing([box, add], 9)).toBeUndefined();
  });
});
