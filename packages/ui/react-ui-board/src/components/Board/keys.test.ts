//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type BoardKeyAction, type BoardKeyEvent, arrowStep, isBoardKey } from './keys.ts';

const ACTIONS: BoardKeyAction[] = ['enter', 'cancel', 'toggle', 'extend', 'selectAll', 'move', 'resize', 'delete'];

const press = (key: string, modifiers: Partial<BoardKeyEvent> = {}): BoardKeyEvent => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

const actionsFor = (event: BoardKeyEvent): BoardKeyAction[] => ACTIONS.filter((action) => isBoardKey(event, action));

describe('board keys', () => {
  test('each chord asks for one action', ({ expect }) => {
    expect(actionsFor(press('Enter'))).toEqual(['enter']);
    expect(actionsFor(press('Escape'))).toEqual(['cancel']);
    expect(actionsFor(press(' '))).toEqual(['toggle']);
    expect(actionsFor(press('ArrowLeft', { shiftKey: true }))).toEqual(['extend']);
    expect(actionsFor(press('ArrowLeft', { altKey: true }))).toEqual(['move']);
    expect(actionsFor(press('ArrowLeft', { altKey: true, shiftKey: true }))).toEqual(['resize']);
    expect(actionsFor(press('Backspace'))).toEqual(['delete']);
  });

  test('a plain arrow is left to the focus group', ({ expect }) => {
    expect(actionsFor(press('ArrowLeft'))).toEqual([]);
  });

  test('select all takes either command key, with Caps Lock on or off, and not the bare letter', ({ expect }) => {
    expect(actionsFor(press('a', { metaKey: true }))).toEqual(['selectAll']);
    expect(actionsFor(press('A', { ctrlKey: true }))).toEqual(['selectAll']);
    expect(actionsFor(press('a'))).toEqual([]);
  });

  test('an unlisted modifier does not match', ({ expect }) => {
    expect(actionsFor(press('Backspace', { metaKey: true }))).toEqual([]);
  });

  test('arrows step one cell', ({ expect }) => {
    expect(arrowStep('ArrowUp')).toEqual({ x: 0, y: -1 });
    expect(arrowStep('ArrowRight')).toEqual({ x: 1, y: 0 });
    expect(arrowStep('Enter')).toEqual({ x: 0, y: 0 });
  });
});
