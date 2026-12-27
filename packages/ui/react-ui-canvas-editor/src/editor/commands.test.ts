//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type KeyEventLike, type SceneMenuCommand, type SceneMenuState, sceneMenuItems } from '@dxos/react-ui-canvas';

import { type CommandState, type CommandTable, type ExtraCommand, SHARED_COMMANDS, buildCommands } from './commands.ts';

const state: SceneMenuState = {
  kind: 'element',
  readonly: false,
  canUndo: true,
  canRedo: false,
  canPaste: true,
  canCreate: true,
  canDelete: true,
  canOrder: true,
  canSnap: true,
  canGroup: true,
  canUngroup: false,
  canMakeObject: true,
};

describe('sceneMenuItems', () => {
  test('one list of commands for both dimensions, with their shortcuts and states', ({ expect }) => {
    const items = sceneMenuItems(state);
    expect(items.map((item) => item.id)).toEqual([
      'undo',
      'redo',
      'cut',
      'copy',
      'paste',
      'duplicate',
      'delete',
      'bring-to-front',
      'send-to-back',
      'snap-to-grid',
      'group',
      'ungroup',
      'make-object',
    ]);
    expect(items.find((item) => item.id === 'redo')?.disabled).toBe(true);
    expect(items.find((item) => item.id === 'copy')?.shortcut).toBeTruthy();
  });

  test('locked: only Copy stays enabled', ({ expect }) => {
    const items = sceneMenuItems({ ...state, readonly: true });
    expect(items.filter((item) => !item.disabled).map((item) => item.id)).toEqual(['copy']);
  });

  test('on empty space the selection commands are left out', ({ expect }) => {
    const ids = sceneMenuItems({ ...state, kind: 'canvas' }).map((item) => item.id);
    expect(ids).toEqual(['undo', 'redo', 'paste']);
  });

  test('restacking is offered on an element, with nothing selected it is not', ({ expect }) => {
    const items = sceneMenuItems({ ...state, canOrder: false });
    expect(items.find((item) => item.id === 'bring-to-front')?.disabled).toBe(true);
    expect(sceneMenuItems(state).find((item) => item.id === 'send-to-back')?.disabled).toBe(false);
    expect(sceneMenuItems({ ...state, kind: 'canvas' }).some((item) => item.id === 'bring-to-front')).toBe(false);
  });

  test('a command table gives the menu its states, so the bar, shortcuts and menu share one source', ({ expect }) => {
    const table = buildCommands({ state: { ...STATE, canRedo: false }, run: RUN });
    const items = table.menuItems('element');
    expect(items.find((item) => item.id === 'redo')?.disabled).toBe(true);
    expect(items.find((item) => item.id === 'ungroup')?.disabled).toBe(true);
    expect(items.find((item) => item.id === 'make-object')?.disabled).toBe(false);
  });
});

const STATE: CommandState = {
  readonly: false,
  selection: ['a', 'b'],
  canUndo: true,
  canRedo: true,
  canUngroup: false,
  canMakeObject: true,
  canOrder: true,
  canSnap: true,
};

const handlers = (onRun: (id: SceneMenuCommand) => void): Record<SceneMenuCommand, () => void> => ({
  'undo': () => onRun('undo'),
  'redo': () => onRun('redo'),
  'cut': () => onRun('cut'),
  'copy': () => onRun('copy'),
  'paste': () => onRun('paste'),
  'duplicate': () => onRun('duplicate'),
  'delete': () => onRun('delete'),
  'bring-to-front': () => onRun('bring-to-front'),
  'send-to-back': () => onRun('send-to-back'),
  'snap-to-grid': () => onRun('snap-to-grid'),
  'group': () => onRun('group'),
  'ungroup': () => onRun('ungroup'),
  'make-object': () => onRun('make-object'),
});

const RUN = handlers(() => {});

describe('buildCommands', () => {
  test('a scene that draws by depth rather than in a stored order offers no restack', ({ expect }) => {
    const table = buildCommands({ state: { ...STATE, canOrder: false }, run: RUN });
    for (const id of ['bring-to-front', 'send-to-back']) {
      expect(table.get(id)?.enabled, id).toBe(false);
    }
    expect(table.get('delete')?.enabled).toBe(true);
  });

  test('2D and 3D configs yield the same shared commands for the same state', ({ expect }) => {
    const join: ExtraCommand = {
      id: 'join',
      label: 'Join',
      icon: 'ph--unite--regular',
      enabled: () => true,
      run: () => {},
    };
    const align: ExtraCommand = {
      id: 'align',
      label: 'Align',
      icon: 'ph--align-left--regular',
      enabled: () => true,
      run: () => {},
    };
    const shared = (table: CommandTable) =>
      table.commands
        .filter((command) => SHARED_COMMANDS.some((id) => id === command.id))
        .map(({ run: _run, ...command }) => command);
    const table3d = buildCommands({ state: STATE, run: RUN, extras: [join] });
    const table2d = buildCommands({ state: STATE, run: RUN, extras: [align] });
    expect(shared(table3d)).toEqual(shared(table2d));
    expect(table3d.get('join')?.enabled).toBe(true);
    expect(table2d.get('join')).toBeUndefined();
  });

  test('locked leaves only copy enabled', ({ expect }) => {
    const join: ExtraCommand = {
      id: 'join',
      label: 'Join',
      icon: 'ph--unite--regular',
      enabled: () => true,
      run: () => {},
    };
    const table = buildCommands({ state: { ...STATE, readonly: true }, run: RUN, extras: [join] });
    expect(table.commands.filter((command) => command.enabled).map((command) => command.id)).toEqual(['copy']);
  });

  test('locked keeps an extra that changes nothing, as it keeps Copy', ({ expect }) => {
    const copyImage: ExtraCommand = {
      id: 'copy-image',
      label: 'Copy as image',
      icon: 'ph--image--regular',
      enabled: () => true,
      locked: true,
      run: () => {},
    };
    const table = buildCommands({ state: { ...STATE, readonly: true }, run: RUN, extras: [copyImage] });
    expect(table.commands.filter((command) => command.enabled).map((command) => command.id)).toEqual([
      'copy',
      'copy-image',
    ]);
  });

  test('the keymap is derived from the table', ({ expect }) => {
    const ran: string[] = [];
    const run = handlers((id) => ran.push(id));
    const table = buildCommands({ state: STATE, run });
    const key = (key: string, modifiers: Partial<KeyEventLike> = {}): KeyEventLike => ({
      key,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      ...modifiers,
    });
    table.keyCommand(key('c', { metaKey: true }))?.run();
    table.keyCommand(key('z', { metaKey: true, shiftKey: true }))?.run();
    table.keyCommand(key('Delete'))?.run();
    expect(ran).toEqual(['copy', 'redo', 'delete']);
    // Each command's label shows the chord its key takes.
    expect(table.get('copy')?.shortcut).toBeTruthy();
    // A disabled command takes no key.
    expect(buildCommands({ state: { ...STATE, selection: [] }, run }).keyCommand(key('Delete'))).toBeUndefined();
  });

  test('without a clipboard the clipboard commands are off, so their keys reach the view', ({ expect }) => {
    const table = buildCommands({ state: { ...STATE, clipboard: false }, run: RUN });
    const off = table.commands.filter((command) => !command.enabled).map((command) => command.id);
    expect(off).toEqual(expect.arrayContaining(['cut', 'copy', 'paste', 'duplicate']));
    expect(table.get('delete')?.enabled).toBe(true);
    expect(
      table.keyCommand({ key: 'c', metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }),
    ).toBeUndefined();
  });
});
