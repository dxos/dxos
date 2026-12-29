//
// Copyright 2026 DXOS.org
//

import type * as Plugin from '@dxos/app-framework/Plugin';
import { Obj } from '@dxos/echo';

import { Drawing } from '#types';

/** Formats named after something other than their renderer: the canvas plugin's own, before it had a type for them. */
const RENDERERS: Readonly<Record<string, string>> = { 'dxos.org/scene': 'canvas' };

/**
 * The word that names a canvas's renderer: a base canvas by its format (`tldraw.com/2` → `tldraw`), a renderer's own
 * type by the end of its typename (`org.dxos.type.canvas.canvas` → `canvas`).
 */
export const getRendererName = (canvas: Obj.Unknown): string | undefined =>
  Drawing.isCanvas(canvas)
    ? canvas.schema && getFormatRenderer(Drawing.getFormat(canvas.schema))
    : Obj.getTypename(canvas)?.split('.').at(-1);

const getFormatRenderer = (format: string): string | undefined =>
  RENDERERS[format] ?? format.split('/').at(-1)?.split('.')[0];

/**
 * The key of the plugin that draws a canvas; plugin keys end in their renderer's name. When it is not installed the key
 * is a guess, which is good enough to search the plugin registry with.
 */
export const getRendererPlugin = (canvas: Obj.Unknown, plugins: readonly Plugin.Plugin[]): string | undefined => {
  const name = getRendererName(canvas);
  return (
    plugins.map(({ meta }) => meta.profile.key).find((key) => key.split('.').at(-1) === name) ??
    (name && `org.dxos.plugin.${name}`)
  );
};
