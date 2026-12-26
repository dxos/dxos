//
// Copyright 2026 DXOS.org
//

import type * as Plugin from '@dxos/app-framework/Plugin';
import { Obj } from '@dxos/echo';

import { Drawing } from '#types';

/**
 * The word that names a canvas's renderer: a base canvas by its format (`tldraw.com/2` → `tldraw`), a renderer's own
 * type by the end of its typename (`org.dxos.type.canvas.canvas` → `canvas`).
 */
export const getRendererName = (canvas: Obj.Unknown): string | undefined =>
  Drawing.isCanvas(canvas)
    ? canvas.schema && Drawing.getFormat(canvas.schema).split('/').at(-1)?.split('.')[0]
    : Obj.getTypename(canvas)?.split('.').at(-1);

/** The plugin that draws a canvas, when it is installed and turned off; plugin keys end in their renderer's name. */
export const findDisabledRenderer = (
  canvas: Obj.Unknown,
  plugins: readonly Plugin.Plugin[],
  enabled: readonly string[],
): Plugin.Plugin | undefined => {
  const name = getRendererName(canvas);
  return plugins.find(
    ({ meta: { profile } }) => profile.key.split('.').at(-1) === name && !enabled.includes(profile.key),
  );
};
