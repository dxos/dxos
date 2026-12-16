//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import type * as VideoGenerator from '@dxos/plugin-studio/VideoGenerator';

import catalog from './catalog.json' with { type: 'json' };

/** What a model's input schema says of `duration`: a range of seconds, or a list of values such as `6s`. */
const Duration = Schema.Struct({
  min: Schema.optional(Schema.Number),
  max: Schema.optional(Schema.Number),
  default: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
  values: Schema.optional(Schema.Array(Schema.Union([Schema.Number, Schema.String]))),
});

/** One text-to-video model as `scripts/update-catalog.mjs` reads it from Cloudflare's model docs. */
export const Model = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  vendor: Schema.String,
  description: Schema.String,
  /** US dollars per second by tier; `default` is always there, the others are keyed by resolution. */
  prices: Schema.Record(Schema.String, Schema.Number),
  duration: Schema.optional(Duration),
  resolutions: Schema.Array(Schema.String),
});
export type Model = Schema.Schema.Type<typeof Model>;

const Catalog = Schema.Struct({ source: Schema.String, models: Schema.Array(Model) });

/** The models of the committed catalog. */
export const models: readonly Model[] = Schema.decodeUnknownSync(Catalog)(catalog).models;

const DEFAULT_SECONDS = 5;

const seconds = (value: number | string): number => (typeof value === 'number' ? value : Number.parseFloat(value));

/** What a provider of the model states about itself. */
export const metadata = (model: Model): VideoGenerator.Metadata => {
  const longest = model.duration?.values ? Math.max(...model.duration.values.map(seconds)) : model.duration?.max;
  return {
    name: model.name,
    model: model.id,
    vendor: model.vendor,
    pricePerSecond: model.prices.default,
    resolutions: model.resolutions,
    ...(longest !== undefined ? { maxDuration: longest } : {}),
  };
};

/** A request fitted to the model: the input it is run with, and the seconds and price that input is billed at. */
export type Fitted = {
  readonly input: Record<string, unknown>;
  readonly duration: number;
  readonly cost: number;
};

/**
 * Fits a request to what the model accepts. A duration is clamped to the model's range, or moved to the shortest
 * listed value that covers it, in the form the model lists it (`6s`); a resolution the model does not list is left
 * to the model's default.
 */
export const fit = (model: Model, request: VideoGenerator.Request): Fitted => {
  const wanted = request.duration ?? DEFAULT_SECONDS;
  const input: Record<string, unknown> = { prompt: request.prompt };
  let duration = wanted;
  const { values, min, max } = model.duration ?? {};
  if (values && values.length > 0) {
    const ascending = [...values].sort((left, right) => seconds(left) - seconds(right));
    const chosen = ascending.find((value) => seconds(value) >= wanted) ?? ascending[ascending.length - 1];
    input.duration = chosen;
    duration = seconds(chosen);
  } else if (model.duration) {
    duration = Math.min(max ?? wanted, Math.max(min ?? wanted, Math.round(wanted)));
    input.duration = duration;
  }

  const resolution = model.resolutions.find((listed) => listed.toLowerCase() === request.resolution?.toLowerCase());
  if (resolution) {
    input.resolution = resolution;
  }
  const price = (resolution && model.prices[resolution.toLowerCase()]) || model.prices.default;
  return { input, duration, cost: Number((price * duration).toFixed(6)) };
};
