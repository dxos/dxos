//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, onTestFinished, test } from 'vitest';

import { makeAccountCheck } from './account-check.ts';

const refusal = (type: string) => Object.assign(new Error(type), { data: { type } });

const setup = (request: (() => Promise<unknown>) | undefined) => {
  const registry = AtomRegistry.make();
  onTestFinished(() => registry.dispose());
  const key = Atom.make<string | undefined>('alice');
  const getAccount = Atom.make(() => request);
  const { missing, refused } = makeAccountCheck({ key, getAccount });
  const unmount = registry.mount(missing);
  onTestFinished(unmount);
  return { key, refused, registry, unmount, get: () => registry.get(missing) };
};

describe('makeAccountCheck', () => {
  test('is true once the service says there is no account', async ({ expect }) => {
    const { get } = setup(() => Promise.reject(refusal('no_account')));
    expect(get()).toBe(false);
    await expect.poll(get).toBe(true);
  });

  test('is false with an account, with nobody to ask, and when the question fails', async ({ expect }) => {
    for (const request of [
      () => Promise.resolve({ email: 'alice@example.com' }),
      undefined,
      () => Promise.reject(new Error('offline')),
      () => Promise.reject(refusal('rate_limited')),
    ]) {
      const { get } = setup(request);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(get()).toBe(false);
    }
  });

  test('asks again when the key changes', async ({ expect }) => {
    let hasAccount = false;
    const { get, key, registry } = setup(() =>
      hasAccount ? Promise.resolve({}) : Promise.reject(refusal('no_account')),
    );
    await expect.poll(get).toBe(true);
    hasAccount = true;
    registry.set(key, 'alice:account');
    await expect.poll(get).toBe(false);
  });

  test('a refusal counts until the key changes or the last reader is gone', async ({ expect }) => {
    const { get, key, refused, registry, unmount } = setup(undefined);
    registry.set(refused, true);
    expect(get()).toBe(true);
    registry.set(key, 'alice:account');
    expect(get()).toBe(false);

    registry.set(refused, true);
    expect(get()).toBe(true);
    unmount();
    await expect.poll(get).toBe(false);
  });
});
