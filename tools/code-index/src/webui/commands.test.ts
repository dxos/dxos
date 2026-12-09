//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { captureState, listCommands, registerCommands, registerState, runCommand } from './commands.ts';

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

  test('an issue records each part by name, and a part that throws is recorded as its error', ({ expect }) => {
    const removeTree = registerState('tree', () => ({ comparing: true }));
    const removeBroken = registerState('broken', () => {
      throw new Error('gone');
    });
    expect(captureState()).toEqual({ tree: { comparing: true }, broken: { error: 'Error: gone' } });
    removeTree();
    removeBroken();
    expect(captureState()).toEqual({});
  });

  test('runCommand runs a registered command by id, and says when there is none', ({ expect }) => {
    let ran = 0;
    const remove = registerCommands([{ id: 'issue.submit', label: 'Submit issue…', run: () => ran++ }]);
    expect(runCommand('issue.submit')).toBe(true);
    expect(ran).toBe(1);
    remove();
    expect(runCommand('issue.submit')).toBe(false);
  });
});
