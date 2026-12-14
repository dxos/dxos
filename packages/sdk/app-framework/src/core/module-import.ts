//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { BaseError } from '@dxos/errors';
import { log } from '@dxos/log';

/**
 * What the failed import was loading: a capability module body, a lazy plugin's definition, or a
 * remote plugin's entry or module chunk.
 */
export type Source = 'module' | 'plugin' | 'remote-plugin';

/**
 * A dynamic `import()` the framework made did not resolve — typically a chunk a deploy has since
 * replaced, or a network failure; a reload of the app fetches the current build.
 * `context.id` names the module or plugin; `context.source` is a {@link Source}.
 */
export class ModuleImportError extends BaseError.extend('ModuleImportError', 'Failed to import module') {}

/**
 * An import named a specifier the page cannot resolve (see {@link isUnresolvedSpecifier}); a reload does not fix it,
 * so it is not a {@link ModuleImportError}. `context.id` names the module or plugin; the `cause` is the browser's error.
 */
export class UnresolvedSpecifierError extends BaseError.extend(
  'UnresolvedSpecifierError',
  'Failed to resolve module specifier',
) {}

/** One reported import failure, as delivered to {@link subscribe} listeners. */
export type Failure = {
  readonly id: string;
  readonly source: Source;
  readonly error: ModuleImportError;
  /** Epoch millis of the failure. */
  readonly timestamp: number;
};

export type Listener = (failure: Failure) => void;

export type ImportOptions = {
  /** Module or plugin id the import belongs to. */
  id: string;
  source: Source;
};

// Kept small: subscribers only need to know a failure happened before they attached, not its full history.
const MAX_BUFFERED = 32;

const listeners = new Set<Listener>();
const failures: Failure[] = [];

/** Whether `error`, or any error in its `cause` chain, is a {@link ModuleImportError}. */
export const isImportFailure = (error: unknown): boolean => {
  const seen = new Set<unknown>();
  let current = error;
  while (current instanceof Error && !seen.has(current)) {
    if (current instanceof ModuleImportError) {
      return true;
    }
    seen.add(current);
    current = current.cause;
  }
  return false;
};

// Chrome, Firefox and Safari wordings for a bare specifier the import map does not map.
const UNRESOLVED_SPECIFIER =
  /Failed to resolve module specifier|was a bare specifier, but was not remapped|does not resolve to a valid URL/;

/**
 * Whether `error` is an import whose specifier the page cannot resolve — code built against an export the host no
 * longer provides. Every build fails it the same way, so a reload cannot fix it.
 */
export const isUnresolvedSpecifier = (error: unknown): error is TypeError =>
  error instanceof TypeError && UNRESOLVED_SPECIFIER.test(error.message);

const notify = (listener: Listener, failure: Failure): void => {
  try {
    listener(failure);
  } catch (error) {
    log.catch(error);
  }
};

/**
 * Records an import failure and notifies every listener. A listener that throws is logged and
 * skipped, so one faulty subscriber cannot hide the failure from the others.
 */
export const report = (failure: Failure): void => {
  log.warn('module import failed', { id: failure.id, source: failure.source, error: failure.error.cause });
  failures.push(failure);
  if (failures.length > MAX_BUFFERED) {
    failures.shift();
  }
  for (const listener of listeners) {
    notify(listener, failure);
  }
};

/**
 * Subscribes to import failures. Failures reported before the call are replayed first, because the
 * consumer that surfaces them (e.g. a toast in the layout plugin) typically activates after the
 * imports that run at startup. A listener that throws on a replayed failure is logged and still subscribed.
 * @returns A function that removes the listener.
 */
export const subscribe = (listener: Listener, { replay = true }: { replay?: boolean } = {}): (() => void) => {
  listeners.add(listener);
  if (replay) {
    for (const failure of [...failures]) {
      notify(listener, failure);
    }
  }
  return () => void listeners.delete(listener);
};

/** The failures reported so far in this session, oldest first. */
export const getFailures = (): readonly Failure[] => [...failures];

/** Drops buffered failures; for tests. */
export const clear = (): void => {
  failures.length = 0;
};

/**
 * Wraps a dynamic-import loader so a rejection is reported once and rethrown as a
 * {@link ModuleImportError}. A rejection that already is one (a nested wrapped loader) is rethrown
 * without reporting it again, and an unresolved specifier (see {@link isUnresolvedSpecifier}) is rethrown as is,
 * so it surfaces as an ordinary plugin failure instead of a reload prompt.
 */
export const wrap =
  <T>(loader: () => Promise<T>, { id, source }: ImportOptions): (() => Promise<T>) =>
  () => {
    let pending: Promise<T>;
    try {
      pending = loader();
    } catch (error) {
      pending = Promise.reject(error);
    }
    return pending.catch((cause: unknown) => {
      if (cause instanceof ModuleImportError || isUnresolvedSpecifier(cause)) {
        throw cause;
      }
      const error = new ModuleImportError({ context: { id, source }, cause });
      report({ id, source, error, timestamp: Date.now() });
      throw error;
    });
  };

/**
 * Runs a dynamic-import loader as an Effect, failing with a reported {@link ModuleImportError}, or with an unreported
 * {@link UnresolvedSpecifierError}.
 */
export const load = <T>(
  loader: () => Promise<T>,
  options: ImportOptions,
): Effect.Effect<T, ModuleImportError | UnresolvedSpecifierError> => {
  const guarded = wrap(loader, options);
  const context = { id: options.id, source: options.source };
  return Effect.tryPromise({
    try: guarded,
    catch: (error) =>
      error instanceof ModuleImportError
        ? error
        : isUnresolvedSpecifier(error)
          ? new UnresolvedSpecifierError({ context, cause: error })
          : new ModuleImportError({ context, cause: error }),
  });
};
