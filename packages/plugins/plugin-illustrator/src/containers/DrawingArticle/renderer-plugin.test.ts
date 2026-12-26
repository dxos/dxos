//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Plugin from '@dxos/app-framework/Plugin';
import { Obj, Type } from '@dxos/echo';
import { DXN } from '@dxos/keys';

import { Drawing } from '#types';

import { findDisabledRenderer, getRendererName } from './renderer-plugin.ts';

class OwnCanvas extends Type.makeObject<OwnCanvas>(DXN.make('org.dxos.type.canvas.canvas', '0.1.0'))(
  Schema.Struct({}),
) {}

const makePlugin = (name: string) =>
  Plugin.make(Plugin.define(Plugin.makeMeta({ key: DXN.make(`org.dxos.plugin.${name}`), name })))();

describe('renderer plugin', () => {
  test('a canvas names its renderer by its type, or by its format', ({ expect }) => {
    expect(getRendererName(Obj.make(OwnCanvas, {}))).toBe('canvas');
    expect(getRendererName(Drawing.makeCanvas({ schema: 'tldraw.com/2' }))).toBe('tldraw');
    expect(getRendererName(Obj.make(Drawing.Canvas, { content: {} }))).toBe(undefined);
  });

  test('its plugin is found only when it is installed and turned off', ({ expect }) => {
    const canvas = Obj.make(OwnCanvas, {});
    const plugins = [makePlugin('tldraw'), makePlugin('canvas')];
    expect(findDisabledRenderer(canvas, plugins, [])?.meta.profile.name).toBe('canvas');
    expect(findDisabledRenderer(canvas, plugins, ['org.dxos.plugin.canvas'])).toBe(undefined);
    expect(findDisabledRenderer(canvas, plugins.slice(0, 1), [])).toBe(undefined);
    expect(findDisabledRenderer(Obj.make(Drawing.Canvas, { content: {} }), plugins, [])).toBe(undefined);
  });
});
