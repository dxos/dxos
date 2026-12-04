//
// Copyright 2026 DXOS.org
//

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';

import { SvgFile } from '@dxos/diagram';
import * as EffectEx from '@dxos/effect/EffectEx';
import { drawnLists2D, gridPitch, viewWorld } from '@dxos/react-ui-canvas';
import { type Scene, findLayout } from '@dxos/scene';

/** Image pixels per scene unit: twice the drawing's size, so a pasted image stays sharp on a high-density screen. */
export const IMAGE_SCALE = 2;

/** The drawing could not be drawn, encoded or written to the clipboard; `message` is shown to the user. */
export class CopyImageError extends Data.TaggedError('CopyImageError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

/**
 * The open 2D layout as an SVG file, drawn by the diagram renderer the canvas exports through: the selection with
 * everything inside it, or the whole layout when nothing is selected.
 */
export const layoutSvg = (
  document: Scene.SceneDocument,
  layout: string,
  selection: readonly string[] = [],
): string | undefined => {
  const { lists } = drawnLists2D(document);
  const view = lists.find((list) => list.id === layout);
  const stored = findLayout(document, layout);
  if (!view) {
    return undefined;
  }

  const objects = viewWorld(view, {
    ...(stored?.dim === '2d' ? { lattice: stored.lattice, grid: gridPitch(stored) } : {}),
    lists: Object.fromEntries(lists.map((list) => [list.id, list])),
    only: selection,
  });
  // Framed round what is copied, wherever it is in the scene.
  return objects.length > 0 ? SvgFile.toSvgFile(objects, { crop: true }) : undefined;
};

const loadImage = (src: string): Effect.Effect<HTMLImageElement, CopyImageError> =>
  Effect.callback<HTMLImageElement, CopyImageError>((resume) => {
    const image = new Image();
    image.onload = () => resume(Effect.succeed(image));
    image.onerror = () =>
      resume(Effect.fail(new CopyImageError({ message: 'The drawing could not be drawn as an image.' })));
    image.src = src;
    return Effect.sync(() => {
      image.onload = null;
      image.onerror = null;
    });
  });

const canvasBlob = (canvas: HTMLCanvasElement): Effect.Effect<Blob, CopyImageError> =>
  Effect.callback<Blob, CopyImageError>((resume) => {
    canvas.toBlob((blob) =>
      resume(
        blob ? Effect.succeed(blob) : Effect.fail(new CopyImageError({ message: 'The image could not be encoded.' })),
      ),
    );
  });

/** An SVG file as a PNG on white: a chat may paste it on a dark ground, where the drawing's dark ink would vanish. */
export const svgToPng = (svg: string, scale = IMAGE_SCALE): Effect.Effect<Blob, CopyImageError> =>
  Effect.gen(function* () {
    const image = yield* loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    const canvas = window.document.createElement('canvas');
    canvas.width = Math.ceil(image.naturalWidth * scale);
    canvas.height = Math.ceil(image.naturalHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      return yield* Effect.fail(new CopyImageError({ message: 'The image could not be drawn.' }));
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight);
    return yield* canvasBlob(canvas);
  });

/**
 * Writes an SVG file to the system clipboard as a PNG, which chat apps paste as an image. The clipboard item takes the
 * image as a promise, so the write starts within the click that asked for it, as Safari requires.
 */
export const copySvgAsImage = (svg: string): Effect.Effect<void, CopyImageError> =>
  Effect.tryPromise({
    try: () => navigator.clipboard.write([new ClipboardItem({ 'image/png': EffectEx.runPromise(svgToPng(svg)) })]),
    catch: (cause) => new CopyImageError({ message: 'The image could not be copied to the clipboard.', cause }),
  });
