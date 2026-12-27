//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { describe, test } from 'vitest';

import { ServiceRuntime } from '@dxos/compute-runtime';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as EffectEx from '@dxos/effect/EffectEx';

import { VideoGenerator } from '#types';

import { cheapestFirst, generateWithinBudget } from './video-generators.ts';

/** A generator that prices a clip at its listed rate and records the prompts it was given. */
const generator = (id: string, pricePerSecond: number, prompts: string[] = []) =>
  Service.provide(VideoGenerator.Contract, {
    id,
    lifecycle: 'application',
    metadata: { name: id, model: id, vendor: 'Test', pricePerSecond, resolutions: ['720p'] },
    make: () =>
      Layer.succeed(VideoGenerator.Contract, {
        generate: ({ prompt, duration = 5 }) => {
          prompts.push(prompt);
          return Effect.succeed({
            url: `https://example.com/${id}.mp4`,
            contentType: 'video/mp4',
            model: id,
            duration,
            cost: pricePerSecond * duration,
          });
        },
      }),
  });

/** Runs an effect against a broker over the given generators. */
const withGenerators = <A, E>(
  providers: readonly Service.AnyProvider[],
  effect: Effect.Effect<A, E, ServiceBroker.ServiceBroker>,
) =>
  Effect.gen(function* () {
    const runtime = yield* ServiceRuntime.make({ hostId: 'local', providers });
    return yield* effect.pipe(Effect.provideService(ServiceBroker.ServiceBroker, runtime.broker));
  }).pipe(Effect.scoped, EffectEx.runPromise);

describe('video generators', () => {
  test('are listed cheapest first, under a price ceiling', async ({ expect }) => {
    const providers = [generator('dear', 0.5), generator('cheap', 0.01), generator('mid', 0.1)];
    const all = await withGenerators(providers, cheapestFirst());
    expect(all.map(({ id }) => id)).toEqual(['cheap', 'mid', 'dear']);
    const capped = await withGenerators(providers, cheapestFirst(0.1));
    expect(capped.map(({ id }) => id)).toEqual(['cheap', 'mid']);
  });

  test('the cheapest generator makes the clip, and the rest of the budget is reported', async ({ expect }) => {
    const prompts: string[] = [];
    const clip = await withGenerators(
      [generator('dear', 0.5), generator('cheap', 0.01, prompts)],
      generateWithinBudget({ prompt: 'a paper boat', budget: 1, duration: 4 }),
    );
    expect(clip).toMatchObject({ generator: 'cheap', model: 'cheap', duration: 4 });
    expect(clip.cost).toBeCloseTo(0.04);
    expect(clip.remaining).toBeCloseTo(0.96);
    expect(prompts).toEqual(['a paper boat']);
  });

  test('a generator named is used when it fits', async ({ expect }) => {
    const clip = await withGenerators(
      [generator('mid', 0.1), generator('cheap', 0.01)],
      generateWithinBudget({ prompt: 'a paper boat', budget: 1, generator: 'mid' }),
    );
    expect(clip.generator).toEqual('mid');
  });

  test('nothing is generated when no generator fits the budget', async ({ expect }) => {
    const prompts: string[] = [];
    const providers = [generator('mid', 0.1, prompts), generator('dear', 0.5, prompts)];
    const error = await withGenerators(
      providers,
      generateWithinBudget({ prompt: 'a paper boat', budget: 0.2, duration: 5 }).pipe(Effect.flip),
    );
    expect(error.message).toContain('No video generator');
    const named = await withGenerators(
      providers,
      generateWithinBudget({ prompt: 'a paper boat', budget: 0.6, duration: 5, generator: 'dear' }).pipe(Effect.flip),
    );
    expect(named.message).toContain('dear');
    expect(prompts).toEqual([]);
  });
});
