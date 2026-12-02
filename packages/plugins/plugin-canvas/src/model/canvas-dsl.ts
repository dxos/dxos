//
// Copyright 2026 DXOS.org
//

import { DSL, applyCommands } from '@dxos/diagram';
import { SceneHandler, adoptDrawn, reattachLinks, redrawnIds } from '@dxos/react-ui-canvas';

import { type Canvas } from '#types';

import { editCanvasContent, readCanvasContent } from './canvas-content.ts';

/**
 * The two texts a drawing has. `intent` is what an author writes (`diagram kind=grid`), and a drawing has one only
 * when a grid diagram can say it; `boxes` is what any drawing prints as, every coordinate and grid included.
 */
export type DslForm = 'intent' | 'boxes';

export type CanvasDsl = {
  /** The drawing as an author would write it, where it can be written that way. */
  intent?: string;
  /** Why it cannot, when it cannot. */
  reasons: readonly string[];
  boxes: string;
};

/** The canvas's open scene as text, in both forms; shapes drawn by hand print too, where the DSL can say them. */
export const canvasDsl = (canvas: Canvas.Canvas): CanvasDsl => {
  const content = readCanvasContent(canvas);
  adoptDrawn(content);
  const { scene } = SceneHandler.read(content);
  const { text, reasons } = DSL.printIntent(scene);
  return { boxes: DSL.print(scene), reasons: reasons ?? [], ...(text === undefined ? {} : { intent: text }) };
};

export type RebuildResult = {
  /** What stopped the text being read; nothing is written while there is one. */
  errors: readonly string[];
  drawn: number;
  cleared: number;
};

/**
 * Makes the drawing what `text` says. The canvas is cleared first, because the text IS the drawing: `applyCommands`
 * touches only the objects its commands name, so an object deleted from the text would otherwise stay on screen.
 * Only records the text was printed from go (those the DSL manages, and the shapes drawn by hand it adopted), since
 * any other shape is in no text and clearing it could not be undone from here; both halves are one edit, so the
 * canvas is never written empty.
 */
export const rebuildCanvas = (canvas: Canvas.Canvas, text: string, form: DslForm): RebuildResult => {
  // Intent has no commands until its diagram is laid out. Box text carries its own coordinates, and solving a
  // layout over it would move the shapes it placed.
  const { commands, problems } = form === 'intent' ? DSL.parse(text) : DSL.read(text);
  const errors = problems.filter(({ severity }) => severity === 'error').map(({ message }) => message);
  if (errors.length > 0) {
    return { errors, drawn: 0, cleared: 0 };
  }
  let cleared = 0;
  let drawn = 0;
  editCanvasContent(canvas, (content) => {
    const renamed = redrawnIds(content, adoptDrawn(content));
    for (const [key, record] of Object.entries(content)) {
      const identity = SceneHandler.identify(record);
      if (identity) {
        delete content[key];
        if (identity.part === undefined) {
          cleared++;
        }
      }
    }
    drawn = applyCommands(content, commands, SceneHandler).upserted.length;
    reattachLinks(content, renamed);
  });
  return { errors, drawn, cleared };
};
