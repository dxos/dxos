//
// Copyright 2026 DXOS.org
//

import { afterEach, describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import * as ModuleImport from './module-import.ts';

const fetchError = () => new TypeError('Failed to fetch dynamically imported module');

describe('ModuleImport', () => {
  afterEach(() => ModuleImport.clear());

  it('reports a rejected loader once and rethrows a ModuleImportError', async () => {
    const reported: ModuleImport.Failure[] = [];
    const unsubscribe = ModuleImport.subscribe((failure) => reported.push(failure));
    const loader = ModuleImport.wrap(() => Promise.reject(fetchError()), { id: 'test.module', source: 'module' });

    const error = await loader().catch((error: unknown) => error);
    unsubscribe();

    expect(ModuleImport.ModuleImportError.is(error)).toBe(true);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toMatchObject({ id: 'test.module', source: 'module' });
    expect(reported[0].error.cause).toBeInstanceOf(TypeError);
  });

  it('reports a loader that throws synchronously', async () => {
    const loader = ModuleImport.wrap(
      () => {
        throw fetchError();
      },
      { id: 'test.sync', source: 'module' },
    );
    await expect(loader()).rejects.toSatisfy(ModuleImport.ModuleImportError.is);
    expect(ModuleImport.getFailures()).toHaveLength(1);
  });

  it('does not report again through a nested wrapper', async () => {
    const inner = ModuleImport.wrap(() => Promise.reject(fetchError()), { id: 'inner', source: 'remote-plugin' });
    const outer = ModuleImport.wrap(inner, { id: 'outer', source: 'module' });
    await outer().catch(() => {});
    expect(ModuleImport.getFailures().map(({ id }) => id)).toEqual(['inner']);
  });

  it('replays earlier failures to a new subscriber', async () => {
    await ModuleImport.wrap(() => Promise.reject(fetchError()), { id: 'early', source: 'plugin' })().catch(() => {});
    const replayed: string[] = [];
    const unsubscribe = ModuleImport.subscribe(({ id }) => replayed.push(id));
    unsubscribe();
    expect(replayed).toEqual(['early']);
  });

  it('keeps a listener that throws during replay subscribed and removable', async () => {
    await ModuleImport.wrap(() => Promise.reject(fetchError()), { id: 'first', source: 'module' })().catch(() => {});
    const seen: string[] = [];
    const unsubscribe = ModuleImport.subscribe(({ id }) => {
      seen.push(id);
      throw new Error('listener failed');
    });
    await ModuleImport.wrap(() => Promise.reject(fetchError()), { id: 'second', source: 'module' })().catch(() => {});
    unsubscribe();
    await ModuleImport.wrap(() => Promise.reject(fetchError()), { id: 'third', source: 'module' })().catch(() => {});
    expect(seen).toEqual(['first', 'second']);
  });

  it('passes a resolved module through without reporting', async () => {
    const loaded = await ModuleImport.wrap(() => Promise.resolve({ default: 1 }), { id: 'ok', source: 'module' })();
    expect(loaded.default).toBe(1);
    expect(ModuleImport.getFailures()).toHaveLength(0);
  });

  it.effect('load fails the effect with a ModuleImportError', () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        ModuleImport.load(() => Promise.reject(fetchError()), { id: 'effect', source: 'module' }),
      );
      expect(Exit.isFailure(exit)).toBe(true);
      expect(ModuleImport.getFailures()).toHaveLength(1);
    }),
  );

  it('rethrows an unresolved specifier as is, without reporting', async () => {
    // The wording Chrome gives a remote plugin built against a subpath the host no longer exports.
    const unresolved = new TypeError(
      'Failed to resolve module specifier "@dxos/app-framework/ui". Relative references must start with either "/", "./", or "../".',
    );
    const error = await ModuleImport.wrap(() => Promise.reject(unresolved), {
      id: 'remote',
      source: 'remote-plugin',
    })().catch((error: unknown) => error);
    expect(error).toBe(unresolved);
    expect(ModuleImport.isImportFailure(error)).toBe(false);
    expect(ModuleImport.getFailures()).toHaveLength(0);
  });

  it.effect('load fails with an UnresolvedSpecifierError for an unresolved specifier', () =>
    Effect.gen(function* () {
      const unresolved = new TypeError(
        'The specifier “@dxos/x” was a bare specifier, but was not remapped to anything.',
      );
      const error = yield* Effect.flip(
        ModuleImport.load(() => Promise.reject(unresolved), { id: 'lazy', source: 'plugin' }),
      );
      expect(error).toBeInstanceOf(ModuleImport.UnresolvedSpecifierError);
      expect(error.cause).toBe(unresolved);
      expect(ModuleImport.isImportFailure(error)).toBe(false);
      expect(ModuleImport.getFailures()).toHaveLength(0);
    }),
  );

  it('isUnresolvedSpecifier matches each browser and not a fetch failure', () => {
    expect(ModuleImport.isUnresolvedSpecifier(new TypeError('Failed to resolve module specifier "x".'))).toBe(true);
    expect(ModuleImport.isUnresolvedSpecifier(new TypeError("Module name, 'x' does not resolve to a valid URL."))).toBe(
      true,
    );
    expect(ModuleImport.isUnresolvedSpecifier(fetchError())).toBe(false);
    expect(ModuleImport.isUnresolvedSpecifier(new Error('Failed to resolve module specifier "x".'))).toBe(false);
  });

  it('isImportFailure finds the error anywhere in the cause chain', () => {
    const importError = new ModuleImport.ModuleImportError({ context: { id: 'x', source: 'module' } });
    expect(ModuleImport.isImportFailure(new Error('outer', { cause: importError }))).toBe(true);
    expect(ModuleImport.isImportFailure(new Error('unrelated'))).toBe(false);
    expect(ModuleImport.isImportFailure(undefined)).toBe(false);
  });
});
