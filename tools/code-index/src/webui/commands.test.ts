//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { captureState, listCommands, registerCommands, registerState } from './commands.ts';

describe('commands', () => {
  test('commands are listed by label while registered, and leave with their part', ({ expect }) => {
    const run = () => undefined;
    const removeTree = registerCommands([{ id: 'tree.goto', label: 'Go to symbol', run }]);
    const removeShell = registerCommands([{ id: 'view.agent', label: 'Show agent', run }]);
    expect(listCommands().map((command) => command.label)).toEqual(['Go to symbol', 'Show agent']);
    removeTree();
    expect(listCommands().map((command) => command.id)).toEqual(['view.agent']);
    removeShell();
    expect(listCommands()).toEqual([]);
  });

  test('a report records each part by name, and a part that throws is recorded as its error', ({ expect }) => {
    const removeTree = registerState('tree', () => ({ comparing: true }));
    const removeBroken = registerState('broken', () => {
      throw new Error('gone');
    });
    expect(captureState()).toEqual({ tree: { comparing: true }, broken: { error: 'Error: gone' } });
    removeTree();
    removeBroken();
    expect(captureState()).toEqual({});
  });
});
