//
// Copyright 2026 DXOS.org
//

/**
 * What the command menu (Cmd+Shift+P) lists, and what an issue records of the page. Each part of the
 * UI registers its own commands and its own account of its state while it is mounted, so the menu
 * and the issue need no knowledge of the parts.
 */

export type Command = {
  readonly id: string;
  readonly label: string;
  /** A sprite icon id, as `@dxos/react-ui`'s `Icon` takes it. */
  readonly icon?: string;
  /** The shortcut, as the menu shows it. */
  readonly shortcut?: string;
  readonly run: () => void;
};

const commands = new Map<string, Command>();
const listeners = new Set<() => void>();
let snapshot: readonly Command[] = [];

const changed = () => {
  snapshot = [...commands.values()].toSorted((left, right) => left.label.localeCompare(right.label));
  listeners.forEach((listener) => listener());
};

/** Adds commands until the returned function is called; a later registration of an id replaces the earlier. */
export const registerCommands = (added: readonly Command[]): (() => void) => {
  added.forEach((command) => commands.set(command.id, command));
  changed();
  return () => {
    added.forEach((command) => commands.get(command.id) === command && commands.delete(command.id));
    changed();
  };
};

/** The command the command menu registers for filing an issue, which the top bar's button runs too. */
export const ISSUE_COMMAND = 'issue.submit';

/** Runs the command registered under `id`; false when none is, so a caller can tell. */
export const runCommand = (id: string): boolean => {
  const command = commands.get(id);
  command?.run();
  return command !== undefined;
};

export const subscribeCommands = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The registered commands, by label; the same array until one is added or removed. */
export const listCommands = (): readonly Command[] => snapshot;

const states = new Map<string, () => unknown>();

/** Contributes a part's state, under `name`, to every issue filed until the returned function is called. */
export const registerState = (name: string, read: () => unknown): (() => void) => {
  states.set(name, read);
  return () => {
    if (states.get(name) === read) {
      states.delete(name);
    }
  };
};

/** Every part's state now; a part whose account throws is recorded as the error rather than dropping the issue. */
export const captureState = (): Record<string, unknown> =>
  Object.fromEntries(
    [...states.entries()].map(([name, read]) => {
      try {
        return [name, read()];
      } catch (error) {
        return [name, { error: String(error) }];
      }
    }),
  );

/** Where an issue was filed from, beyond what the parts say of themselves. */
export const pageMetadata = () => ({
  url: window.location.href,
  time: new Date().toISOString(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  userAgent: navigator.userAgent,
  viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
  theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
});
