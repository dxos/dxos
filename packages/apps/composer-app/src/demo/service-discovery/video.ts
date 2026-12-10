//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Service from '@dxos/compute/Service';
import * as VideoGenerator from '@dxos/plugin-studio/VideoGenerator';

import clipUrl from './victoria-teaser.mp4?inline';

export const MODEL = 'mock/teaser';

/** Listed like a real model, so the meter prices its clip and a filter on price finds it. */
export const METADATA: VideoGenerator.Metadata = {
  name: 'Mock teaser model',
  model: MODEL,
  vendor: 'Mock',
  pricePerSecond: 0.03,
  resolutions: ['720p'],
  maxDuration: 5,
};

/** The clip the mock returns: a few seconds rendered locally, at most the model's limit. */
export const CLIP_SECONDS = 3;

/** Answers every request with the same locally rendered clip, priced at its listed rate; nothing is billed. */
export const generate = (request: VideoGenerator.Request): Effect.Effect<VideoGenerator.Clip> => {
  const duration = Math.min(request.duration ?? CLIP_SECONDS, METADATA.maxDuration ?? CLIP_SECONDS);
  return Effect.succeed({
    url: clipUrl,
    contentType: 'video/mp4',
    model: MODEL,
    duration,
    cost: Number((METADATA.pricePerSecond * duration).toFixed(4)),
  });
};

export const provider = (): Service.AnyProvider =>
  Service.provide(VideoGenerator.Contract, {
    id: MODEL,
    lifecycle: 'space',
    metadata: METADATA,
    make: () => Layer.succeed(VideoGenerator.Contract, { generate }),
  });
