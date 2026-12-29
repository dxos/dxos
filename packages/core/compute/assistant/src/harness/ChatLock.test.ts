//
// Copyright 2026 DXOS.org
//

import { afterEach, describe, expect, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import * as Scheduler from 'effect/Scheduler';
import { vi } from 'vitest';

import * as ChatLock from './ChatLock.ts';

const CHAT = 'echo:/chat';

const sole = ChatLock.ifFree(CHAT, (hold) => Effect.succeed(hold.sole));

describe('ChatLock', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.live('a process that holds the chat is alone, and keeps the others out for as long as it runs', () =>
    Effect.gen(function* () {
      const held = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const holder = yield* ChatLock.exclusive(
        CHAT,
        (hold) => Deferred.succeed(held, undefined).pipe(Effect.andThen(Deferred.await(release)), Effect.as(hold.sole)),
        Effect.void,
      ).pipe(Effect.forkChild);
      yield* Deferred.await(held);
      expect(yield* sole).toEqual(Option.none());
      yield* Deferred.succeed(release, undefined);
      expect(yield* Fiber.join(holder)).toBe(true);
      expect(yield* sole).toEqual(Option.some(true));
    }),
  );

  it.live('a request withdrawn before it is granted leaves the chat free', () =>
    Effect.gen(function* () {
      const { locks } = navigator;
      // Node grants within the call; a browser asks another process, and so grants later.
      const request = (name: string, options: LockOptions, granted: LockGrantedCallback<void>) =>
        locks.request(name, options, async (lock) => {
          await new Promise((resolve) => setTimeout(resolve));
          return granted(lock);
        });
      vi.stubGlobal('navigator', { locks: { request } });
      const asked = yield* ChatLock.ifFree(CHAT, () => Effect.void).pipe(Effect.forkChild({ startImmediately: true }));
      yield* Fiber.interrupt(asked);
      expect(yield* ChatLock.exclusive(CHAT, (hold) => Effect.succeed(hold.sole), Effect.void)).toBe(true);
    }),
  );

  for (const [title, take] of [
    ['one that does not wait', () => ChatLock.ifFree(CHAT, () => Effect.void)],
    ['one that waits', () => ChatLock.exclusive(CHAT, () => Effect.void, Effect.void)],
  ] as const) {
    it.live(`a process interrupted right after its request leaves the chat free: ${title}`, () =>
      Effect.gen(function* () {
        const { locks } = navigator;
        const waits = title === 'one that waits';
        let requested = false;
        const request = (name: string, options: LockOptions, granted: LockGrantedCallback<void>) => {
          // Refused once, so that the process goes on to wait.
          if (waits && options.ifAvailable) {
            return Promise.resolve(granted(null));
          }
          requested = true;
          return locks.request(name, options, granted);
        };
        vi.stubGlobal('navigator', { locks: { request } });
        // The fiber gives way at its first step after the request, as one does whose share of the event loop is spent.
        const scheduler = new Scheduler.MixedScheduler();
        scheduler.shouldYield = () => requested;
        const asked = yield* take().pipe(
          Effect.provideService(Scheduler.Scheduler, scheduler),
          Effect.forkChild({ startImmediately: true }),
        );
        while (!requested) {
          yield* Effect.yieldNow;
        }
        yield* Fiber.interrupt(asked);
        vi.unstubAllGlobals();
        expect(yield* sole).toEqual(Option.some(true));
      }),
    );
  }

  it.live('a host with no tabs is alone without a lock', () =>
    Effect.gen(function* () {
      vi.stubGlobal('navigator', {});
      expect(yield* sole).toEqual(Option.some(true));
    }),
  );

  // What a browser offers a page served insecurely, and one with an opaque origin.
  for (const [title, navigator] of [
    ['has no locks', {}],
    ['refuses them', { locks: { request: () => Promise.reject(new DOMException('Denied.', 'SecurityError')) } }],
  ] as const) {
    it.live(`a browser that ${title} runs the chat, but never as one that is alone`, () =>
      Effect.gen(function* () {
        vi.stubGlobal('location', { href: 'http://composer.example/' });
        vi.stubGlobal('navigator', navigator);
        expect(yield* sole).toEqual(Option.some(false));
        expect(yield* ChatLock.exclusive(CHAT, (hold) => Effect.succeed(hold.sole), Effect.void)).toBe(false);
      }),
    );
  }
});
