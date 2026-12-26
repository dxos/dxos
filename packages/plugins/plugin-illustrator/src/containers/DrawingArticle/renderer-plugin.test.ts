//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Plugin from '@dxos/app-framework/Plugin';
import { Obj, Type } from '@dxos/echo';
import { DXN } from '@dxos/keys';

import { Drawing } from '#types';

import { getRendererName, getRendererPlugin } from './renderer-plugin.ts';

class OwnCanvas extends Type.makeObject<OwnCanvas>(DXN.make('org.dxos.type.canvas.canvas', '0.1.0'))(
  Schema.Struct({}),
) {}

const makePlugin = (key: string) => Plugin.make(Plugin.define(Plugin.makeMeta({ key: DXN.make(key), name: key })))();

describe('renderer plugin', () => {
  test('a canvas names its renderer by its type, or by its format', ({ expect }) => {
    expect(getRendererName(Obj.make(OwnCanvas, {}))).toBe('canvas');
    expect(getRendererName(Drawing.makeCanvas({ schema: 'tldraw.com/2' }))).toBe('tldraw');
    expect(getRendererName(Drawing.makeCanvas({ schema: 'dxos.org/scene/1' }))).toBe('canvas');
    expect(getRendererName(Obj.make(Drawing.Canvas, { content: {} }))).toBe(undefined);
  });

  test('its plugin is the installed one of that name, or a guess at its key', ({ expect }) => {
    const canvas = Obj.make(OwnCanvas, {});
    const plugins = [makePlugin('org.dxos.plugin.tldraw'), makePlugin('com.example.plugin.canvas')];
    expect(getRendererPlugin(canvas, plugins)).toBe('com.example.plugin.canvas');
    expect(getRendererPlugin(canvas, plugins.slice(0, 1))).toBe('org.dxos.plugin.canvas');
    expect(getRendererPlugin(Obj.make(Drawing.Canvas, { content: {} }), plugins)).toBe(undefined);
  });
});
