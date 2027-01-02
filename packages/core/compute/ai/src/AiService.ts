//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type * as DecisionModel from 'effect/ai/DecisionModel';
import type * as LanguageModel from 'effect/ai/LanguageModel';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { DXN } from '@dxos/keys';

import { AiModelNotAvailableError } from './errors.ts';
import type * as ExtractionModel from './ExtractionModel.ts';
import * as Model from './Model.ts';

export type ServiceMetadata = {
  name: string;
};

/** Options for resolving a model: the provider to resolve through (defaults to edge) plus model options. */
export type ResolveOptions = Model.Options & {
  readonly provider?: DXN.DXN;
};

/** Maps a model DXN onto a `LanguageModel` layer. */
export type LanguageModelResolver = (
  model: DXN.DXN,
  options?: ResolveOptions,
) => Layer.Layer<LanguageModel.LanguageModel, AiModelNotAvailableError, never>;

/** Maps a model DXN onto a `DecisionModel` layer. */
export type DecisionModelResolver = (
  model: DXN.DXN,
  options?: ResolveOptions,
) => Layer.Layer<DecisionModel.DecisionModel, AiModelNotAvailableError, never>;

/** Maps a model DXN onto an `ExtractionModel` layer. */
export type ExtractionModelResolver = (
  model: DXN.DXN,
  options?: ResolveOptions,
) => Layer.Layer<ExtractionModel.ExtractionModel, AiModelNotAvailableError, never>;

export interface Service {
  /**
   * Service metadata.
   */
  readonly metadata?: ServiceMetadata;

  /**
   * Maps a model name onto a `LanguageModel` layer.
   */
  readonly languageModel: LanguageModelResolver;

  /**
   * Maps a model name onto a `DecisionModel` layer.
   */
  readonly decisionModel: DecisionModelResolver;

  /**
   * Maps a model name onto an `ExtractionModel` layer.
   */
  readonly extractionModel: ExtractionModelResolver;
}

/**
 * AI Model Factory.
 */
export class AiService extends Context.Service<AiService, Service>()('@dxos/ai/AiService') {}

/**
 * Module-level alias for the tag itself (usable as `Effect<Service, never, AiService>`) so
 * callers importing the namespace avoid the doubled `AiService.AiService`.
 */
export const tag: Effect.Effect<Service, never, AiService> = AiService;

/** Module-level alias for the tag's own `key`, so callers avoid the doubled `AiService.AiService.key`. */
export const key = AiService.key;

const unavailable = <A>(model: DXN.DXN): Layer.Layer<A, AiModelNotAvailableError> =>
  Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model)));

/**
 * Builds a service from the resolvers it has; a kind of model it cannot resolve fails as not
 * available, so a service that only serves language models need not stub decision or extraction models.
 */
export const make = ({
  metadata,
  languageModel = unavailable,
  decisionModel = unavailable,
  extractionModel = unavailable,
}: Partial<Service>): Service => ({ metadata, languageModel, decisionModel, extractionModel });

/**
 * Resolves a language model layer from a bare NSID name — validated at compile time like
 * {@link DXN.make} and constructed to a model DXN internally. Call sites pass the literal id; a value
 * already held as a `DXN.DXN` is resolved via the service's {@link Service.languageModel} (or
 * `DXN.getName` for the helper).
 */
export const languageModel: {
  <Id extends string>(
    model: [DXN.Name<Id>] extends [never] ? `Invalid NSID "${Id}": final segment must be camelCase (no hyphens)` : Id,
    options?: ResolveOptions,
  ): Layer.Layer<LanguageModel.LanguageModel, AiModelNotAvailableError, AiService>;
} = (
  model: string,
  options?: ResolveOptions,
): Layer.Layer<LanguageModel.LanguageModel, AiModelNotAvailableError, AiService> =>
  AiService.pipe(
    Effect.map((service) =>
      // Merged after the catalog's limits, so a service that states its own model's limits is the one believed.
      Layer.merge(
        Layer.succeed(Model.CurrentLimits, Model.limits(DXN.make(model), options?.provider)),
        service.languageModel(DXN.make(model), options),
      ),
    ),
    Layer.unwrap,
  );

/**
 * Resolves a decision model layer from a bare NSID name, validated like {@link languageModel}, or from
 * a model DXN already in hand (a catalog entry's `id`, e.g. `Model.cloudflareJev.id`).
 */
export const decisionModel: {
  (
    model: DXN.DXN,
    options?: ResolveOptions,
  ): Layer.Layer<DecisionModel.DecisionModel, AiModelNotAvailableError, AiService>;
  <Id extends string>(
    model: [DXN.Name<Id>] extends [never] ? `Invalid NSID "${Id}": final segment must be camelCase (no hyphens)` : Id,
    options?: ResolveOptions,
  ): Layer.Layer<DecisionModel.DecisionModel, AiModelNotAvailableError, AiService>;
} = (
  model: string,
  options?: ResolveOptions,
): Layer.Layer<DecisionModel.DecisionModel, AiModelNotAvailableError, AiService> =>
  AiService.pipe(
    Effect.map((service) => service.decisionModel(DXN.isDXN(model) ? model : DXN.make(model), options)),
    Layer.unwrap,
  );

/** Resolves an extraction model layer from a model DXN (a catalog entry's `id`, e.g. `Model.cloudflareClairic.id`). */
export const extractionModel = (
  model: DXN.DXN,
  options?: ResolveOptions,
): Layer.Layer<ExtractionModel.ExtractionModel, AiModelNotAvailableError, AiService> =>
  AiService.pipe(
    Effect.map((service) => service.extractionModel(model, options)),
    Layer.unwrap,
  );

export const notAvailable = Layer.succeed(AiService, make({}));
