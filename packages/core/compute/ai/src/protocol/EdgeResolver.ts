//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';

import * as AiModelResolver from '../AiModelResolver.ts';
import { AiModelNotAvailableError } from '../errors.ts';
import * as Model from '../Model.ts';
import * as Provider from '../Provider.ts';
import * as AiProtocolClient from './AiProtocolClient.ts';

export type Options<R> = {
  /** Origin and path of the protocol's routes, e.g. `https://edge.dxos.network/ai`. */
  readonly baseUrl?: string;
  /**
   * Wraps the `HttpClient` for one model's requests, e.g. to add the caller's own key for the provider that
   * serves it (`X-BYOK`). The base client is in context.
   */
  readonly client?: (model: Model.Model) => Layer.Layer<HttpClient.HttpClient, never, HttpClient.HttpClient | R>;
};

/**
 * Serves every model EDGE serves over the AI protocol (`Model.servedOverProtocol`), whoever develops it: EDGE maps each
 * request onto the upstream that serves the model, so this resolver needs no provider SDK.
 */
export const make = <R = never>(
  options: Options<R> = {},
): Layer.Layer<AiModelResolver.AiModelResolver, never, HttpClient.HttpClient | R> =>
  AiModelResolver.resolver(
    { name: 'Edge' },
    Effect.gen(function* () {
      const context = yield* Effect.context<HttpClient.HttpClient | R>();
      return (model, resolveOptions) => {
        if (resolveOptions?.provider !== undefined && resolveOptions.provider !== Provider.edge.id) {
          return Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model)));
        }
        const info = Model.servedOverProtocol().find((entry) => entry.id === model);
        if (!info) {
          return Layer.unwrap(Effect.fail(new AiModelNotAvailableError(model)));
        }
        const base = Layer.succeedContext(context);
        // EDGE's own catalog can be older than the app's, and its fallback is too small for a model that thinks.
        const maxOutputTokens = info.characteristics?.maxTokens;
        const client = options.client ? options.client(info).pipe(Layer.provide(base)) : base;
        return AiProtocolClient.layer({
          model,
          ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
          ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
          ...(resolveOptions?.thinking !== undefined ? { thinking: resolveOptions.thinking } : {}),
        }).pipe(Layer.provide(client));
      };
    }),
  );

/** Credential service hosts whose key a request may carry as `X-BYOK`, by the developer of the model it asks for. */
const BYOK_SOURCES: Readonly<Record<string, string>> = {
  'com.anthropic': 'anthropic.com',
  'com.deepseek': 'deepseek.com',
};

/** The credential service whose key EDGE forwards to the provider serving `model`, when the caller has one. */
export const byokSource = (model: Model.Model): string | undefined => BYOK_SOURCES[Model.developer(model.id)];
