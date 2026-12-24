//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Database, Ref } from '@dxos/echo';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as Sheet from '@dxos/plugin-sheet/Sheet';

import { DIAGRAM_COMMANDS } from './compiled.ts';
import { canvasDrawingSchemas, loadDiagramDrawings } from './diagrams.ts';
import { type Docs, makeDocs } from './docs.ts';
import { makeEchoBenchmarks, makeEchoDesign } from './echo-design.ts';
import { makePluginMetrics } from './metrics.ts';
import { architectureDiagrams } from './sets.ts';

export type Provides = {
  /** Every diagram's drawing, by diagram id. */
  readonly drawings: ReadonlyMap<string, Drawing.Drawing>;
  readonly docs: Docs;
  /** Per-plugin LOC, PRs and tests, with a bar chart of them. */
  readonly metrics: Sheet.Sheet;
  /** The ECHO design document, embedding the three ECHO diagrams and the benchmarks sheet. */
  readonly design: Markdown.Document;
  /** ECHO benchmark timings against their targets, with a bar chart. */
  readonly benchmarks: Sheet.Sheet;
};

/** Composer and EDGE as nested canvas drawings, with the seven documents that introduce them and the layers around them, and a sheet of plugin metrics. Spec: `CONTENT.md`. */
export const Partial: SampleSpace.Partial<Provides> = SampleSpace.partial('architecture', {
  schemas: [...canvasDrawingSchemas, Markdown.Document, Sheet.Sheet, Sheet.Chart],
  run: () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const set = architectureDiagrams(DIAGRAM_COMMANDS);
      // The DSL compiler is promise-based at this boundary; a failure is a broken bundled diagram, so a defect.
      const drawings = yield* Effect.promise(() => loadDiagramDrawings(db, set));
      const composer = drawings.get('composer');
      const data = drawings.get('composer-data');
      const edge = drawings.get('edge');
      const plugin = drawings.get('composer-plugin');
      const compute = drawings.get('composer-compute');
      if (!composer || !data || !edge || !plugin || !compute) {
        return yield* Effect.die(new Error('The architecture diagram set is missing an overview.'));
      }
      const [model, sync, query] = ['echo-model', 'echo-sync', 'echo-query'].map((id) => drawings.get(id));
      if (!model || !sync || !query) {
        return yield* Effect.die(new Error('The architecture diagram set is missing an ECHO diagram.'));
      }
      // The documents introduce the diagrams and embed them; every other diagram is reached by drilling into a box.
      const docs = makeDocs({ composer, data, edge, plugin, compute, sync });
      const guides = [docs.composer, docs.dxos, docs.edge, docs.halo, docs.mesh, docs.plugins, docs.agents];
      for (const doc of guides) {
        yield* Database.add(doc);
      }
      const metrics = yield* Database.add(makePluginMetrics());
      const benchmarks = yield* Database.add(makeEchoBenchmarks());
      const design = yield* Database.add(
        makeEchoDesign({ 'echo-model': model, 'echo-sync': sync, 'echo-query': query, 'echo-benchmarks': benchmarks }),
      );
      yield* SampleSpace.collection(
        'Architecture',
        [...guides, design, composer, edge, metrics].map((object) => Ref.make(object)),
      );
      return { drawings, docs, metrics, design, benchmarks };
    }),
});
