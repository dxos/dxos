//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { buildCommands } from './commands.ts';
import { radialMenuItems } from './SceneRadialMenu.tsx';

const tableFor = (readonly: boolean) =>
  buildCommands({
    state: {
      readonly,
      selection: ['a'],
      canUndo: true,
      canRedo: true,
      canUngroup: false,
      canMakeObject: true,
      canOrder: true,
      canSnap: true,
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
      'snap-to-grid': () => {},
      'group': () => {},
      'ungroup': () => {},
      'make-object': () => {},
    },
  });

const table = tableFor(false);

describe('radialMenuItems', () => {
  test('every command keeps its slot whatever the menu offers; one not offered is disabled', ({ expect }) => {
    const element = radialMenuItems(table, table.menuItems('element'));
    const empty = radialMenuItems(table, table.menuItems('canvas'));
    expect(empty.map((item) => item.id)).toEqual(element.map((item) => item.id));
    expect(empty.find((item) => item.id === 'paste')?.disabled).toBe(false);
    expect(empty.find((item) => item.id === 'delete')?.disabled).toBe(true);
    expect(empty.find((item) => item.id === 'arrange')?.disabled).toBe(true);
  });

  test('a submenu with a command that runs is enabled, so its arc opens', ({ expect }) => {
    const items = radialMenuItems(table, table.menuItems('element'));
    for (const id of ['arrange', 'group-menu', 'edit']) {
      const submenu = items.find((item) => item.id === id);
      expect(submenu?.disabled, id).toBe(false);
      expect(
        submenu?.items?.some((item) => !item.disabled),
        id,
      ).toBe(true);
    }
  });

  test('locked, only the commands that change nothing are shown, each at its own angle', ({ expect }) => {
    const locked = tableFor(true);
    const element = radialMenuItems(locked, locked.menuItems('element'), true);
    expect(element.map(({ id, angle, disabled }) => ({ id, angle, disabled }))).toEqual([
      { id: 'copy', angle: 120, disabled: false },
    ]);
    // No slice is left that can not open or run.
    expect(element.some((item) => item.items !== undefined)).toBe(false);
    const empty = radialMenuItems(locked, locked.menuItems('canvas'), true);
    expect(empty.map(({ id, disabled }) => ({ id, disabled }))).toEqual([{ id: 'copy', disabled: true }]);
  });

  test("every entry has a fixed angle from the top, leaving the last slot for a link end's lead", ({ expect }) => {
    const items = radialMenuItems(table, table.menuItems('element'));
    expect(items.map((item) => item.angle)).toEqual([0, 40, 80, 120, 160, 200, 240, 280]);
  });
});
