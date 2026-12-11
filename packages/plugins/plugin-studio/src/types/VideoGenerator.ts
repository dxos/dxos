//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Service from '@dxos/compute/Service';

/** What a clip is asked for; a generator fits the duration and resolution to what its model accepts. */
export const Request = Schema.Struct({
  prompt: Schema.String,
  /** Seconds. */
  duration: Schema.optional(Schema.Number),
  /** One of the generator's `resolutions`; another value is left to the model's default. */
  resolution: Schema.optional(Schema.String),
});
export type Request = Schema.Schema.Type<typeof Request>;

export const Clip = Schema.Struct({
  url: Schema.String,
  contentType: Schema.String,
  model: Schema.String,
  /** Seconds the model was asked for, after fitting. */
  duration: Schema.Number,
  /** US dollars, from the generator's listed price; the provider's bill is the authority. */
  cost: Schema.Number,
});
export type Clip = Schema.Schema.Type<typeof Clip>;

/**
 * A text-to-video model. Several plugins provide it at once, one provider per model, and a consumer chooses by the
 * price and limits each states.
 */
export const Contract = Service.make('org.dxos.service.studio.videoGenerator', {
  version: '0.1.0',
  metadata: {
    name: Schema.String,
    model: Schema.String,
    vendor: Schema.String,
    /** US dollars per second of video at the model's default settings. */
    pricePerSecond: Schema.Number,
    resolutions: Schema.Array(Schema.String),
    /** Seconds; absent when the model states no limit. */
    maxDuration: Schema.optional(Schema.Number),
  },
  methods: {
    generate: { payload: Request, success: Clip },
  },
  properties: {},
  events: {},
});

/** What a video generator states about itself, for a consumer to choose one by. */
export type Metadata = Service.Metadata<typeof Contract>;

export type Client = Service.Client<(typeof Contract)['shape']>;
