//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { type DXN } from '@dxos/keys';

import { AiModelNotAvailableError } from './errors.ts';
import type * as TranscriptionModel from './TranscriptionModel.ts';

/** Maps a model DXN onto a `TranscriptionModel` layer. */
export type TranscriptionModelResolver = (
  model: DXN.DXN,
) => Layer.Layer<TranscriptionModel.TranscriptionModel, AiModelNotAvailableError>;

export interface Service {
  /** Maps a model name onto a `TranscriptionModel` layer. */
  readonly transcriptionModel: TranscriptionModelResolver;
}

/** Resolves speech-to-text models, as `AiService` resolves language models. */
export class TranscriptionService extends Context.Service<TranscriptionService, Service>()(
  '@dxos/ai/TranscriptionService',
) {}

/** Resolves a transcription model layer from a model DXN (a catalog entry's `id`, e.g. `Model.deepgramFlux.id`). */
export const model = (
  model: DXN.DXN,
): Layer.Layer<TranscriptionModel.TranscriptionModel, AiModelNotAvailableError, TranscriptionService> =>
  TranscriptionService.pipe(
    Effect.map((service) => service.transcriptionModel(model)),
    Layer.unwrap,
  );

export const notAvailable = Layer.succeed(TranscriptionService, {
  transcriptionModel: (model) => Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model))),
});
