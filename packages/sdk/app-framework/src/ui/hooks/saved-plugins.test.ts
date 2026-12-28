//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { DXN } from '@dxos/keys';

import { Plugin } from '../../core/index.ts';
import { resolveSavedPlugins } from './saved-plugins.ts';

const key = (name: string) => `org.dxos.plugin.${name}`;

const makePlugin = (name: string, options: { dependsOn?: string[]; tags?: string[] } = {}) =>
  Plugin.define(Plugin.makeMeta({ key: DXN.make(key(name)), name, ...options })).pipe(Plugin.make)();

const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(key);
const plugins = [
  makePlugin('a'),
  makePlugin('b'),
  makePlugin('c', { dependsOn: [b] }),
  makePlugin('d', { dependsOn: [c] }),
];

describe('resolveSavedPlugins', () => {
  test('a profile with no saved list gets the defaults', ({ expect }) => {
    const saved = { enabled: [], offered: undefined };
    expect(resolveSavedPlugins({ saved, defaults: [a, b], plugins })).toEqual({ enabled: [a, b], offered: [a, b] });
  });

  test('a new default is enabled once, and stays off when turned off', ({ expect }) => {
    const first = resolveSavedPlugins({ saved: { enabled: [a], offered: [a] }, defaults: [a, b], plugins });
    expect(first).toEqual({ enabled: [a, b], offered: [a, b] });
    const second = resolveSavedPlugins({ saved: { enabled: [a], offered: first.offered }, defaults: [a, b], plugins });
    expect(second.enabled).toEqual([a]);
  });

  test('a default that is dropped and comes back is not offered again', ({ expect }) => {
    const { offered } = resolveSavedPlugins({ saved: { enabled: [a], offered: [a, b] }, defaults: [a], plugins });
    expect(offered).toEqual([a, b]);
    expect(resolveSavedPlugins({ saved: { enabled: [a], offered }, defaults: [a, b], plugins }).enabled).toEqual([a]);
  });

  test('a profile with no record is offered the recent defaults alone', ({ expect }) => {
    const saved = { enabled: [b], offered: undefined };
    // `a` may have been turned off, so it is left as it is; `d` is not a default.
    expect(resolveSavedPlugins({ saved, defaults: [a, b, c], recentDefaults: [c, d], plugins })).toEqual({
      enabled: [b, c],
      offered: [a, b, c],
    });
    expect(resolveSavedPlugins({ saved, defaults: [a, b, c], plugins }).enabled).toEqual([b]);
  });

  test('a new default does not bring back a plugin it needs that was turned off', ({ expect }) => {
    const saved = { enabled: [a], offered: [a, b] };
    expect(resolveSavedPlugins({ saved, defaults: [a, b, c, d], plugins }).enabled).toEqual([a]);
    // Never offered, so not turned off.
    expect(
      resolveSavedPlugins({ saved: { enabled: [a], offered: [a] }, defaults: [a, b, c, d], plugins }).enabled,
    ).toEqual([a, b, c, d]);
  });

  test('a core plugin is on whatever the saved list says', ({ expect }) => {
    const core = [makePlugin('b', { tags: ['system'] }), makePlugin('c', { dependsOn: [b] })];
    const saved = { enabled: [a], offered: [a, b] };
    expect(resolveSavedPlugins({ saved, defaults: [a, b, c], plugins: core }).enabled).toEqual([a, c]);
  });
});
