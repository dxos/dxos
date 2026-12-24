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
  const { makeMissing, refusals } = makeAccountCheck({ key, getAccount });
  const missing = makeMissing();
  const unmount = registry.mount(missing);
  onTestFinished(unmount);
  const refuse = () => registry.update(refusals, (count) => count + 1);
  /** Another control, shown while the first still is. */
  const show = () => {
    const other = makeMissing();
    onTestFinished(registry.mount(other));
    return () => registry.get(other);
  };
  return { key, refuse, registry, show, unmount, get: () => registry.get(missing) };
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
    const { get, key, refuse, registry, unmount } = setup(undefined);
    refuse();
    expect(get()).toBe(true);
    registry.set(key, 'alice:account');
    expect(get()).toBe(false);

    refuse();
    expect(get()).toBe(true);
    unmount();
    await expect.poll(get).toBe(false);
  });

  test('a control asks for itself while another is still shown', async ({ expect }) => {
    let hasAccount = false;
    const { get, show } = setup(() => (hasAccount ? Promise.resolve({}) : Promise.reject(refusal('no_account'))));
    await expect.poll(get).toBe(true);
    await expect.poll(show()).toBe(true);
    hasAccount = true;
    const other = show();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(other()).toBe(false);
  });

  test('a refusal counts for the controls shown, not for a later one', ({ expect }) => {
    const { get, refuse, show } = setup(undefined);
    const other = show();
    refuse();
    expect(get()).toBe(true);
    expect(other()).toBe(true);
    const later = show();
    expect(later()).toBe(false);
    refuse();
    expect(later()).toBe(true);
  });
});
