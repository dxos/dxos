//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as Operation from '@dxos/compute/Operation';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Filter } from '@dxos/echo';
import { BaseError } from '@dxos/errors';

import { type StudioOperation, VideoGenerator } from '#types';

/** No generator fits the budget, or the one named is not offered; `context` says what was asked. */
export class ClipBudgetError extends BaseError.extend('ClipBudgetError', 'No video generator fits the budget.') {}

/** The generators the broker reaches at or under a price, cheapest first. */
export const cheapestFirst = (maxPricePerSecond?: number) =>
  ServiceBroker.query(
    VideoGenerator.Contract,
    maxPricePerSecond === undefined ? undefined : Filter.props({ pricePerSecond: Filter.lte(maxPricePerSecond) }),
  ).pipe(
    Effect.map((generators) =>
      [...generators].sort((left, right) => left.metadata.pricePerSecond - right.metadata.pricePerSecond),
    ),
  );

const DEFAULT_DURATION = 5;

/** Makes a clip with the generator named, or the cheapest, whose listed price keeps the clip within the budget. */
export const generateWithinBudget = Effect.fn(function* ({
  prompt,
  budget,
  duration = DEFAULT_DURATION,
  resolution,
  generator,
}: Operation.Definition.Input<typeof StudioOperation.GenerateClip>) {
  // A price ceiling is the budget spread over the clip, so the query itself leaves out what cannot fit.
  const affordable = yield* cheapestFirst(budget / duration);
  const chosen = generator ? affordable.find(({ id }) => id === generator) : affordable[0];
  if (!chosen) {
    return yield* Effect.fail(
      new ClipBudgetError({
        message: generator
          ? `Generator ${generator} is not offered at $${budget} for ${duration}s.`
          : `No video generator makes a ${duration}s clip for $${budget}.`,
        context: { budget, duration, generator },
      }),
    );
  }
  const client = yield* chosen;
  const clip = yield* client.generate({ prompt, duration, ...(resolution ? { resolution } : {}) });
  return { ...clip, generator: chosen.id, remaining: budget - clip.cost };
}, Effect.scoped);
