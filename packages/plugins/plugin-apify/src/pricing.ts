//
// Copyright 2026 DXOS.org
//

import type * as Schema from 'effect/Schema';

import { isRecord, stringOf } from './services/transport.ts';

/** The event Apify charges once per item an actor writes to its default dataset. */
const RESULT_EVENT = 'apify-default-dataset-item';

/** The event Apify charges when a run starts. */
const START_EVENT = 'apify-actor-start';

/**
 * What a run costs, in US dollars, at the price an account on Apify's free plan pays (the highest tier):
 * `primaryEventUsd` is the price of the event the actor names as its main one, `perResultUsd` that of each dataset
 * item where the actor charges per item, and `events` every event's price by name.
 */
export type Pricing = {
  readonly model: string;
  readonly free: boolean;
  readonly primaryEvent?: string;
  readonly primaryEventUsd?: number;
  readonly perResultUsd?: number;
  readonly startUsd?: number;
  readonly pricePerUnitUsd?: number;
  readonly events?: Readonly<Record<string, number>>;
};

const usd = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** One event's price: its flat price, else the free tier's, else the highest tier listed. */
const eventPrice = (event: Readonly<Record<string, unknown>>): number | undefined => {
  const flat = usd(event.eventPriceUsd);
  if (flat !== undefined) {
    return flat;
  }
  const tiers = isRecord(event.eventTieredPricingUsd) ? event.eventTieredPricingUsd : {};
  const free = tiers.FREE;
  const freePrice = isRecord(free) ? usd(free.tieredEventPriceUsd) : undefined;
  if (freePrice !== undefined) {
    return freePrice;
  }
  const prices = Object.values(tiers).flatMap((tier) => {
    const price = isRecord(tier) ? usd(tier.tieredEventPriceUsd) : undefined;
    return price === undefined ? [] : [price];
  });
  return prices.length > 0 ? Math.max(...prices) : undefined;
};

/** Reads an actor's `currentPricingInfo`; an actor that states none is read as free, as the store shows it. */
export const normalize = (info: unknown): Pricing => {
  if (!isRecord(info)) {
    return { model: 'FREE', free: true };
  }
  const model = stringOf(info.pricingModel) ?? 'UNKNOWN';
  if (model === 'FREE') {
    return { model, free: true };
  }
  const perEvent = isRecord(info.pricingPerEvent) ? info.pricingPerEvent : {};
  const charges = isRecord(perEvent.actorChargeEvents) ? perEvent.actorChargeEvents : {};
  const events: Record<string, number> = {};
  let primaryEvent: string | undefined;
  for (const [name, event] of Object.entries(charges)) {
    const price = isRecord(event) ? eventPrice(event) : undefined;
    if (price !== undefined) {
      events[name] = price;
    }
    if (isRecord(event) && event.isPrimaryEvent === true) {
      primaryEvent = name;
    }
  }
  const pricePerUnitUsd = usd(info.pricePerUnitUsd);
  const primaryEventUsd = primaryEvent === undefined ? undefined : events[primaryEvent];
  const perResultUsd = events[RESULT_EVENT];
  const startUsd = events[START_EVENT];
  return {
    model,
    free: false,
    ...(primaryEvent !== undefined ? { primaryEvent } : {}),
    ...(primaryEventUsd !== undefined ? { primaryEventUsd } : {}),
    ...(perResultUsd !== undefined ? { perResultUsd } : {}),
    ...(startUsd !== undefined ? { startUsd } : {}),
    ...(pricePerUnitUsd !== undefined ? { pricePerUnitUsd } : {}),
    ...(Object.keys(events).length > 0 ? { events } : {}),
  };
};

/** The price an agent compares actors by: nothing for a free one, else its main event's price. */
export const headlinePrice = (pricing: Pricing): number | undefined =>
  pricing.free ? 0 : (pricing.primaryEventUsd ?? pricing.perResultUsd ?? pricing.pricePerUnitUsd);

export const toJson = (pricing: Pricing): Readonly<Record<string, Schema.Json>> => ({ ...pricing });
