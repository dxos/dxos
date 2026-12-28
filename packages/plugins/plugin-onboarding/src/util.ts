//
// Copyright 2025 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import { type Client } from '@dxos/client';
import { type Credential } from '@dxos/client/halo';
import { type Context } from '@dxos/context';
import { invariant } from '@dxos/invariant';
import { InvalidRecoveryTokenError } from '@dxos/protocols';
import { toPublicKey } from '@dxos/protocols/buf';

/**
 * Whether a failed recovery was EDGE refusing the token itself — walks the wrapper chain because
 * the error arrives wrapped, with the cause under `context` rather than `cause`.
 */
export const isInvalidRecoveryToken = (error: unknown): boolean => {
  // Wrapped errors can produce cyclic chains, so track what has been seen.
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current);
    if (InvalidRecoveryTokenError.is(current)) {
      return true;
    }
    const { cause, context } = current as { cause?: unknown; context?: { error?: unknown } };
    current = cause ?? context?.error;
  }
  return false;
};

export const removeQueryParamByValue = (valueToRemove: string) => {
  if (typeof window === 'undefined') {
    return;
  }
  const url = new URL(window.location.href);
  const params = Array.from(url.searchParams.entries());
  const match = params.find(([_, value]) => value === valueToRemove);
  if (match) {
    const next = new URLSearchParams();
    let removed = false;
    for (const [key, value] of params) {
      if (!removed && key === match[0] && value === valueToRemove) {
        removed = true;
        continue;
      }
      next.append(key, value);
    }
    url.search = next.toString();
    history.replaceState({}, document.title, url.href);
  }
};

// TODO(wittjosiah): Factor out to sdk.
//   Currently the HaloProxy.queryCredentials method is synchronous.
//   Since it is synchronous, it only returns credentials that are already loaded in the client.
//   This function ensures that all credentials on disk are loaded into the client before returning.
export const queryAllCredentials = (client: Client) => {
  const identitySpace = toPublicKey(client.halo.identity.get()?.spaceKey);
  if (!identitySpace) {
    return Promise.resolve([] as Credential[]);
  }

  invariant(client.services.services.SpacesService, 'SpacesService not available');
  const stream = client.services.services.SpacesService.queryCredentials({
    spaceKey: identitySpace,
    noTail: true,
  });
  invariant(stream, 'queryCredentials stream not available');

  return new Promise<Credential[]>((resolve, reject) => {
    const credentials: Credential[] = [];
    stream.subscribe(
      (credential) => {
        credentials.push(credential);
      },
      (err) => {
        if (err) {
          reject(err);
        } else {
          resolve(credentials);
        }
      },
    );
  });
};

export const isPageVisible = (): boolean => typeof document === 'undefined' || document.visibilityState === 'visible';

/** Resolves once the page is visible, or when `ctx` is disposed. */
export const whenPageVisible = (ctx: Context): Promise<void> =>
  new Promise((resolve) => {
    // `onDispose` on a disposed context runs `done` before `removeDispose` is assigned.
    if (ctx.disposed || isPageVisible()) {
      resolve();
      return;
    }
    const done = () => {
      document.removeEventListener('visibilitychange', onChange);
      removeDispose();
      resolve();
    };
    const onChange = () => isPageVisible() && done();
    document.addEventListener('visibilitychange', onChange);
    const removeDispose = ctx.onDispose(done);
  });

/** Resolves once `predicate` holds for the atom's value, or when `ctx` is disposed. */
export const whenAtom = <T>(
  ctx: Context,
  registry: Registry.AtomRegistry,
  atom: Atom.Atom<T>,
  predicate: (value: T) => boolean,
): Promise<void> =>
  new Promise((resolve) => {
    if (ctx.disposed || predicate(registry.get(atom))) {
      resolve();
      return;
    }
    const done = () => {
      unsubscribe();
      removeDispose();
      resolve();
    };
    const unsubscribe = registry.subscribe(atom, (value) => predicate(value) && done());
    const removeDispose = ctx.onDispose(done);
  });

/**
 * Resolves once the local device is known, after `timeout`, or when `ctx` is disposed. The device arrives separately
 * from the identity, and nothing can be signed for Hub without it.
 */
export const whenDeviceKnown = (ctx: Context, client: Client, { timeout }: { timeout: number }): Promise<void> =>
  new Promise((resolve) => {
    if (ctx.disposed || client.halo.device) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      subscription.unsubscribe();
      removeDispose();
      resolve();
    };
    const timer = setTimeout(done, timeout);
    const subscription = client.halo.devices.subscribe(() => {
      if (client.halo.device) {
        // Deferred, since the first call comes before `subscription` is assigned.
        queueMicrotask(done);
      }
    });
    const removeDispose = ctx.onDispose(done);
  });
