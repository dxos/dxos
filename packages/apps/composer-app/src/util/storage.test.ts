//
// Copyright 2026 DXOS.org
//

import { describe, test, vi } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { requestPersistentStorage } from './storage.ts';

describe('requestPersistentStorage', () => {
  test('requests persistence when storage is best-effort', async ({ expect }) => {
    const storage = { persisted: vi.fn(async () => false), persist: vi.fn(async () => true) };
    expect(await EffectEx.runPromise(requestPersistentStorage(storage))).toBe(true);
    expect(storage.persist).toHaveBeenCalledOnce();
  });

  test('does not ask again once storage is persistent', async ({ expect }) => {
    const storage = { persisted: vi.fn(async () => true), persist: vi.fn(async () => true) };
    expect(await EffectEx.runPromise(requestPersistentStorage(storage))).toBe(true);
    expect(storage.persist).not.toHaveBeenCalled();
  });

  test('reports a denial', async ({ expect }) => {
    const storage = { persisted: async () => false, persist: async () => false };
    expect(await EffectEx.runPromise(requestPersistentStorage(storage))).toBe(false);
  });

  test('does not fail when the request throws', async ({ expect }) => {
    const storage = {
      persisted: async () => false,
      persist: async () => {
        throw new TypeError('not allowed');
      },
    };
    expect(await EffectEx.runPromise(requestPersistentStorage(storage))).toBe(false);
  });
});
