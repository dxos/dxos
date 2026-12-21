//
// Copyright 2026 DXOS.org
//

// The board's keyboard bindings in one table, in the shape of `react-ui-canvas`'s, so that the two can share one matcher.

/** One chord: `key` as `KeyboardEvent.key` (letters lower-case); every modifier it does not name must be up. */
export type BoardKeyBinding = {
  key: string;
  /** The platform command key: Meta on macOS, Control elsewhere; either satisfies it. */
  meta?: boolean;
  shift?: boolean;
  alt?: boolean;
};

/** What a key does while a tile has focus. Plain arrows are not here: the focus group moves between tiles. */
export type BoardKeyAction = 'enter' | 'cancel' | 'toggle' | 'extend' | 'selectAll' | 'move' | 'resize' | 'delete';

const arrows = (modifiers: Omit<BoardKeyBinding, 'key'>): BoardKeyBinding[] =>
  ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].map((key) => ({ key, ...modifiers }));

export const BOARD_KEY_BINDINGS: Record<BoardKeyAction, BoardKeyBinding[]> = {
  enter: [{ key: 'Enter' }],
  cancel: [{ key: 'Escape' }],
  toggle: [{ key: ' ' }],
  extend: arrows({ shift: true }),
  selectAll: [{ key: 'a', meta: true }],
  move: arrows({ alt: true }),
  resize: arrows({ alt: true, shift: true }),
  delete: [{ key: 'Delete' }, { key: 'Backspace' }],
};

/** The subset of a keyboard event the bindings read, so tests can pass a literal. */
export type BoardKeyEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

const matches = (event: BoardKeyEvent, { key, meta = false, shift = false, alt = false }: BoardKeyBinding): boolean =>
  // Caps Lock reports a letter in upper case.
  (key.length === 1 ? event.key.toLowerCase() : event.key) === key &&
  (event.metaKey || event.ctrlKey) === meta &&
  event.shiftKey === shift &&
  event.altKey === alt;

export const isBoardKey = (event: BoardKeyEvent, action: BoardKeyAction): boolean =>
  BOARD_KEY_BINDINGS[action].some((binding) => matches(event, binding));

const ARROW_STEPS: Record<string, { x: number; y: number }> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** The cell step an arrow key asks for; no step for any other key. */
export const arrowStep = (key: string): { x: number; y: number } => ARROW_STEPS[key] ?? { x: 0, y: 0 };
