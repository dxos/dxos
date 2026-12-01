//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { buildCommands } from './commands.ts';
import { radialMenuItems } from './SceneRadialMenu.tsx';

const table = buildCommands({
  state: {
    readonly: false,
    selection: ['a'],
    canUndo: true,
    canRedo: true,
    canUngroup: false,
    canMakeObject: true,
    canOrder: true,
  },
  run: {
    'undo': () => {},
    'redo': () => {},
    'cut': () => {},
    'copy': () => {},
    'paste': () => {},
    'duplicate': () => {},
    'delete': () => {},
    'bring-to-front': () => {},
    'send-to-back': () => {},
    'group': () => {},
    'ungroup': () => {},
    'make-object': () => {},
  },
});

describe('radialMenuItems', () => {
  test('every command keeps its slot whatever the menu offers; one not offered is disabled', ({ expect }) => {
    const element = radialMenuItems(table, table.menuItems('element'));
    const empty = radialMenuItems(table, table.menuItems('canvas'));
    expect(empty.map((item) => item.id)).toEqual(element.map((item) => item.id));
    expect(empty.find((item) => item.id === 'paste')?.disabled).toBe(false);
    expect(empty.find((item) => item.id === 'delete')?.disabled).toBe(true);
    expect(empty.find((item) => item.id === 'arrange')?.disabled).toBe(true);
  });

  test("every entry has a fixed angle from the top, leaving the last slot for a link end's lead", ({ expect }) => {
    const items = radialMenuItems(table, table.menuItems('element'));
    expect(items.map((item) => item.angle)).toEqual([0, 40, 80, 120, 160, 200, 240, 280]);
  });
});
