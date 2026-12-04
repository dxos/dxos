//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Collection, Database, Obj, Ref } from '@dxos/echo';
import * as Architecture from '@dxos/plugin-canvas/Architecture';
import type * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as Presentation from '@dxos/plugin-presenter/Presentation';

import { DIAGRAMS, diagramCommands, diagramTitle, makeStudioDeck, studioCanvas } from './deck.ts';

export type Provides = {
  /** The presentation: a slide per markdown file, the diagram slides embedding their drawings. */
  readonly deck: Presentation.Presentation;
  /** Every diagram's drawing, by diagram id. */
  readonly drawings: ReadonlyMap<string, Drawing.Drawing>;
};

/** The studio diagrams as canvas drawings, each built from its `.dx` text, and the deck whose slides embed them. */
export const Partial: SampleSpace.Partial<Provides> = SampleSpace.partial('studio', {
  schemas: [...Architecture.canvasDrawingSchemas, Presentation.Presentation, Presentation.Slide, Presentation.Template],
  run: () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      // Read-only: a slide is looked at, and an editable canvas brings a rail that takes a corner of every one.
      const drawings = new Map(
        DIAGRAMS.map((diagram) => [
          diagram.id,
          Architecture.addCanvasDrawing(db, {
            name: diagramTitle(diagram.id),
            commands: diagramCommands(diagram),
            readonly: true,
            settings: studioCanvas(diagram),
          }),
        ]),
      );
      const deck = yield* Database.add(makeStudioDeck(drawings));
      // The drawings are what the slides embed, so they sit in a folder beside the presentation rather than around it.
      const diagrams = yield* Database.add(
        Obj.make(Collection.Collection, {
          name: 'Diagrams',
          objects: [...drawings.values()].map((drawing) => Ref.make(drawing)),
        }),
      );
      yield* SampleSpace.collection(
        'Deck',
        [deck, diagrams].map((object) => Ref.make(object)),
      );
      return { deck, drawings };
    }),
});
