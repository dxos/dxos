//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { getPluginKey } from './plugin-key.ts';

describe('getPluginKey', () => {
  test('names the plugin by the first part of the type', ({ expect }) => {
    expect(getPluginKey('org.dxos.type.kanban')).toBe('org.dxos.plugin.kanban');
    expect(getPluginKey('org.dxos.type.chess.state')).toBe('org.dxos.plugin.chess');
    expect(getPluginKey('com.example.type.note')).toBe('com.example.plugin.note');
    expect(getPluginKey('note')).toBeUndefined();
  });
});
