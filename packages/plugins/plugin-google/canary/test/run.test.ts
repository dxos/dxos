//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Result from 'effect/Result';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { runThenRelease } from '../run.ts';

class Client extends Context.Service<Client, { readonly name: string }>()('canary/test/Client') {}

/** A client whose release never finishes, as a client stuck closing its spaces does. */
const hangingClient = Layer.effect(
  Client,
  Effect.acquireRelease(Effect.succeed({ name: 'canary' }), () => Effect.never),
);

describe('runThenRelease', () => {
  test('returns the result when the client does not shut down', async ({ expect }) => {
    const released = await EffectEx.runPromise(
      runThenRelease(
        Effect.gen(function* () {
          const { name } = yield* Client;
          return `report of ${name}`;
        }),
        hangingClient,
        Duration.millis(50),
      ),
    );
    expect(released.result).toEqual(Result.succeed('report of canary'));
    expect(released.teardownHung).toBe('the client did not shut down within 50ms');
  });

  test('tears the client down before returning', async ({ expect }) => {
    const events: string[] = [];
    const client = Layer.effect(
      Client,
      Effect.acquireRelease(Effect.succeed({ name: 'canary' }), () => Effect.sync(() => events.push('released'))),
    );
    const released = await EffectEx.runPromise(
      runThenRelease(
        Effect.sync(() => events.push('ran')),
        client,
        Duration.seconds(5),
      ),
    );
    expect(events).toEqual(['ran', 'released']);
    expect(released.teardownHung).toBeUndefined();
  });

  test('returns the failure of a run that failed', async ({ expect }) => {
    const released = await EffectEx.runPromise(runThenRelease(Effect.fail('boom'), hangingClient, Duration.millis(50)));
    expect(released.result).toEqual(Result.fail('boom'));
  });
});
