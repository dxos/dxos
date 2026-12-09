//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Ontology from '../Ontology.ts';
import * as Store from '../Store.ts';
import * as CodeIndex from './CodeIndex.ts';
import type * as Events from './Events.ts';
import * as Log from './Log.ts';

const PROJECT = 'services-tests';

const document = (path: string): Ontology.FileDocument => ({
  '@context': Ontology.CONTEXT,
  '@id': Ontology.fileIri(path).value,
  '@type': 'File',
  path,
  'language': 'typescript',
  'size': 1,
  'mtime': 1,
  'hash': `hash-${path}`,
  'inPackage': Ontology.packageIri('@dxos/test').value,
  'imports': [],
  'importsType': [],
  'importsModule': [],
  'reexports': [],
  'declares': [],
});

/** What a program published, and whether it cleared the canvas, as the agent would write them to the log. */
type Published = { presented: Events.Presented[]; cleared: number };

/** The services over a real store and log, holding two files of one package. */
describe('CodeIndex', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'code-index-services-'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const run = <A, E>(program: Effect.Effect<A, E, CodeIndex.Services>) => {
    const published: Published = { presented: [], cleared: 0 };
    const store = Store.layer(dir);
    const log = Log.layer(dir);
    const services = Layer.mergeAll(
      CodeIndex.indexLayer,
      CodeIndex.projectLayer({
        projectId: PROJECT,
        present: (presented) => Effect.sync(() => published.presented.push(presented)),
        clear: Effect.sync(() => {
          published.cleared++;
        }),
      }),
    ).pipe(Layer.provideMerge(Layer.merge(store, log)));
    return EffectEx.runPromise(
      Effect.gen(function* () {
        const index = yield* Store.Store;
        for (const path of ['packages/a/src/index.ts', 'packages/b/src/index.ts']) {
          yield* index.putDocument(document(path));
        }
        yield* (yield* Log.Log).createProject({ id: PROJECT }).pipe(Effect.ignore);
        const value = yield* Effect.result(program);
        return { value, published };
      }).pipe(Effect.provide(services), Effect.scoped),
    );
  };

  test('`Rdf.query` reaches the real index', async () => {
    const { value } = await run(
      Effect.gen(function* () {
        const rdf = yield* CodeIndex.Rdf;
        return yield* rdf.query(`PREFIX deus: <${Ontology.PREFIX}>
          SELECT ?path WHERE { ?file deus:path ?path } ORDER BY ?path LIMIT 5`);
      }),
    );
    expect(value._tag === 'Success' && value.success.map((row) => row.path)).toEqual([
      'packages/a/src/index.ts',
      'packages/b/src/index.ts',
    ]);
  });

  test('`Storage` round-trips a JSON value', async () => {
    const { value } = await run(
      Effect.gen(function* () {
        const storage = yield* CodeIndex.Storage;
        yield* storage.set('note', { kept: true });
        return { note: yield* storage.get('note'), keys: yield* storage.keys };
      }),
    );
    expect(value._tag === 'Success' && value.success).toEqual({ note: { kept: true }, keys: ['note'] });
  });

  test('`Display.diagram` publishes DSL as written, and a graph value written out as DSL', async () => {
    const { value, published } = await run(
      Effect.gen(function* () {
        const display = yield* CodeIndex.Display;
        yield* display.diagram(
          { flow: 'right', nodes: [{ id: '@dxos/a', label: 'A' }], edges: [{ from: '@dxos/a', to: 'b' }] },
          'A diagram',
        );
        yield* display.diagram('node x\nnode y below x\nedge x owns y');
      }),
    );
    expect(value._tag).toBe('Success');
    expect(published.presented.map((event) => [event.kind, event.title, event.content])).toEqual([
      ['diagram', 'A diagram', 'diagram flow=right\nnode "@dxos/a" "A"\nnode b\nedge "@dxos/a" -> b'],
      ['diagram', undefined, 'node x\nnode y below x\nedge x owns y'],
    ]);
  });

  test('a diagram that does not read fails with where, and publishes nothing', async () => {
    const { value, published } = await run(
      Effect.gen(function* () {
        yield* (yield* CodeIndex.Display).diagram('node a\nedge a -> b');
      }),
    );
    expect(value._tag === 'Failure' && value.failure.message).toMatch(/does not read:\n {2}2:\d+ /);
    expect(published.presented).toEqual([]);
  });

  test('a box whose ref is an index IRI with no facts fails, and publishes nothing', async () => {
    const { value, published } = await run(
      Effect.gen(function* () {
        yield* (yield* CodeIndex.Display).diagram('node a ref="https://dxos.org/deus/file/no/such/file.ts"');
      }),
    );
    expect(value._tag === 'Failure' && value.failure.message).toContain('https://dxos.org/deus/file/no/such/file.ts');
    expect(published.presented).toEqual([]);
  });

  test('`Display.diagram` succeeds with the IRI edges no triple links', async () => {
    const file = Ontology.fileIri('packages/a/src/index.ts').value;
    const other = Ontology.fileIri('packages/b/src/index.ts').value;
    const pkg = Ontology.packageIri('@dxos/test').value;
    const { value } = await run(
      Effect.gen(function* () {
        return yield* (yield* CodeIndex.Display).diagram(
          [
            `node pkg ref="${pkg}"`,
            `node file ref="${file}"`,
            `node other ref="${other}"`,
            'edge file -> pkg "in"',
            'edge file -> other "imports"',
          ].join('\n'),
        );
      }),
    );
    expect(value._tag === 'Success' && value.success).toEqual({ unbacked: ['file -> other'] });
  });

  test('every display kind arrives with its kind intact, and `clear` empties the canvas', async () => {
    const { published } = await run(
      Effect.gen(function* () {
        const display = yield* CodeIndex.Display;
        yield* display.markdown('# heading');
        yield* display.json({ a: 1 });
        yield* display.table([{ a: 1 }]);
        yield* display.text('plain');
        yield* display.clear;
      }),
    );
    expect(published.presented.map((event) => event.kind)).toEqual(['markdown', 'json', 'table', 'text']);
    expect(published.cleared).toBe(1);
  });

  test('`Design.subgraph` scores the index with no decision model, ready for `Display.graph`', async () => {
    const { value, published } = await run(
      Effect.gen(function* () {
        const graph = yield* (yield* CodeIndex.DesignService).subgraph('what does the package index export?');
        yield* (yield* CodeIndex.Display).graph(graph, 'Design');
        return graph.scorer;
      }),
    );
    expect(value._tag === 'Success' && value.success).toBe('baseline');
    expect(published.presented.map((event) => [event.kind, event.title])).toEqual([['graph', 'Design']]);
  });
});
