//
// Copyright 2026 DXOS.org
//
// @import-as-namespace
//

import * as AnthropicClient from '@effect/ai-anthropic/AnthropicClient';
import * as AnthropicLanguageModel from '@effect/ai-anthropic/AnthropicLanguageModel';
import * as AiError from 'effect/ai/AiError';
import type * as LanguageModel from 'effect/ai/LanguageModel';
import * as Config from 'effect/Config';
import * as Console from 'effect/Console';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';

import { AiModelNotAvailableError, AiModelResolver, AiService, Model } from '@dxos/ai';
import * as ChatCompletionsAdapter from '@dxos/ai/chat-completions';
import { AnthropicResolver } from '@dxos/ai/resolvers';

/**
 * The two model back-ends. Ollama is the default — the whole point is a workspace that runs with no
 * account and no egress — and Anthropic is the escape hatch for a host that cannot run a 20B model
 * locally. Both are plain `LanguageModel` layers, so nothing downstream knows which is in play.
 */

export class ModelError extends Data.TaggedError('code-index/ModelError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export const OLLAMA_ENDPOINT = 'http://localhost:11434';

export const DEFAULT_OLLAMA_MODEL = 'gpt-oss:20b';

/**
 * Composer's Anthropic models, by the short name a flag or the web UI's picker takes. They are Composer's own catalog
 * entries, resolved by its Anthropic resolver, so a model the catalog retires leaves here with it.
 */
export const ANTHROPIC_CHOICES = [
  { name: 'opus', model: Model.claudeOpus5 },
  { name: 'sonnet', model: Model.claudeSonnet5 },
  { name: 'haiku', model: Model.claudeHaiku55 },
] as const;

export const DEFAULT_ANTHROPIC_MODEL = 'sonnet';

/** The small model that explores the index for a design question: cheap, fast, and good at SPARQL. */
export const DEFAULT_EXPLORER_MODEL = 'haiku';

/** A model the user can pick for a turn: its short name and the catalog's label. */
export type Choice = { readonly name: string; readonly label: string };

/**
 * The models a turn may pick from, the server's own first when the catalog does not name it; a local model is the one
 * Ollama serves, so there is nothing to pick.
 */
export const choices = (selection: Selection): readonly Choice[] => {
  if (selection.provider !== 'anthropic') {
    return [];
  }
  const catalog = ANTHROPIC_CHOICES.map(({ name, model }) => ({ name, label: model.label }));
  return catalog.some((choice) => choice.name === selection.model)
    ? catalog
    : [{ name: selection.model, label: selection.model }, ...catalog];
};

/** The catalog entry a name stands for: a short name, the entry's back-end name, or its id. */
const catalogEntry = (name: string): Model.Model | undefined =>
  ANTHROPIC_CHOICES.find(
    (choice) => choice.name === name || choice.model.backend === name || String(choice.model.id) === name,
  )?.model;

export type Provider = 'ollama' | 'anthropic';

export const PROVIDERS: readonly Provider[] = ['ollama', 'anthropic'];

export const isProvider = (value: string): value is Provider => PROVIDERS.includes(value as Provider);

export type Selection = {
  readonly provider: Provider;
  readonly model: string;
  readonly endpoint?: string;
};

/** The model a flagless invocation gets: local, unless only a key is available. */
export const defaults = (env: Record<string, string | undefined> = process.env): Selection =>
  env.CODE_INDEX_MODEL !== undefined
    ? { provider: env.CODE_INDEX_PROVIDER === 'anthropic' ? 'anthropic' : 'ollama', model: env.CODE_INDEX_MODEL }
    : { provider: 'ollama', model: DEFAULT_OLLAMA_MODEL };

/**
 * Ollama over its own `/api/chat` dialect rather than the OpenAI-compatible path: the adapter
 * speaks it directly, and Ollama's compatibility layer drops fields this needs.
 */
const ollama = (model: string, endpoint: string): Layer.Layer<LanguageModel.LanguageModel> =>
  ChatCompletionsAdapter.layer(model).pipe(
    Layer.provide(
      ChatCompletionsAdapter.clientLayer({ baseUrl: endpoint, apiFormat: 'ollama', provider: 'ollama' }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
  );

/** A model layer that fails to build with `error`. */
const failed = (error: ModelError): Layer.Layer<LanguageModel.LanguageModel, ModelError> =>
  Layer.effectContext(Effect.fail(error));

/**
 * Anthropic, keyed from `DX_ANTHROPIC_API_KEY` or `ANTHROPIC_API_KEY`. The key is read as a
 * `Redacted` so a failed request cannot print it.
 */
const anthropic = (model: string): Layer.Layer<LanguageModel.LanguageModel, ModelError> =>
  Layer.unwrap(
    Effect.map(
      Config.Redacted('DX_ANTHROPIC_API_KEY').pipe(
        Config.orElse(() => Config.Redacted('ANTHROPIC_API_KEY')),
        Effect.mapError(
          () =>
            new ModelError({
              message: 'Anthropic needs DX_ANTHROPIC_API_KEY (or ANTHROPIC_API_KEY) in the environment.',
            }),
        ),
      ),
      (apiKey): Layer.Layer<LanguageModel.LanguageModel, ModelError> => {
        const client = AnthropicClient.layer({ apiKey: Redacted.make(Redacted.value(apiKey)) }).pipe(
          Layer.provide(FetchHttpClient.layer),
        );
        const entry = catalogEntry(model);
        // Any other name is a model id the API takes as it is, for a model the catalog does not list.
        if (entry === undefined) {
          return AnthropicLanguageModel.layer({ model }).pipe(Layer.provide(client));
        }
        // As Composer resolves it: the catalog gives the back-end name, the token ceiling and whether it thinks.
        const resolved: Layer.Layer<LanguageModel.LanguageModel, AiModelNotAvailableError, AiService.AiService> =
          Layer.unwrap(Effect.map(AiService.tag, (service) => service.languageModel(entry.id)));
        // Fresh: a build memoizes the shared `buildAiService` by reference, and System One's must keep its own resolver.
        const service: Layer.Layer<AiService.AiService> = Layer.fresh(AiModelResolver.buildAiService).pipe(
          Layer.provide(AnthropicResolver.make().pipe(Layer.provide(client))),
        );
        return resolved.pipe(
          Layer.provide(service),
          Layer.catchCause((cause) => failed(new ModelError({ message: `Cannot resolve ${entry.label}.`, cause }))),
        );
      },
    ),
  );

/** The language model for a selection. */
export const layer = (selection: Selection): Layer.Layer<LanguageModel.LanguageModel, ModelError> =>
  selection.provider === 'anthropic'
    ? anthropic(selection.model)
    : ollama(selection.model, selection.endpoint ?? OLLAMA_ENDPOINT);

/**
 * Picks the model for each turn. The default is the selection the server started with; a turn may name one of
 * `choices` instead.
 */
export interface ChooserApi {
  readonly default: string;
  readonly choices: readonly Choice[];
  /** The language model a turn named, or none when it named the default or no model it may pick. */
  readonly languageModel: (
    name: string | undefined,
  ) => Layer.Layer<LanguageModel.LanguageModel, ModelError> | undefined;
}

export class Chooser extends Context.Service<Chooser, ChooserApi>()('code-index/Models/Chooser') {}

export const chooserLayer = (selection: Selection): Layer.Layer<Chooser> =>
  Layer.succeed(Chooser, {
    default: selection.model,
    choices: choices(selection),
    languageModel: (name) =>
      name === undefined || name === selection.model || !choices(selection).some((choice) => choice.name === name)
        ? undefined
        : layer({ ...selection, model: name }),
  });

/** Resolves a `--provider`/`--model` pair, filling in each provider's own default model. */
export const select = (options: {
  readonly provider?: string;
  readonly model?: string;
  readonly endpoint?: string;
}): Effect.Effect<Selection, ModelError> => {
  const configured = defaults();
  const provider = options.provider ?? (options.model !== undefined ? 'ollama' : configured.provider);
  if (!isProvider(provider)) {
    return Effect.fail(new ModelError({ message: `Unknown provider: ${provider}. Use ollama or anthropic.` }));
  }
  // The environment's model counts too, and only for the provider it was configured against: a
  // `CODE_INDEX_MODEL` naming an Ollama tag must not be handed to Anthropic because a `--provider`
  // flag moved. A flag always wins; the built-in default is the last resort.
  const fromEnvironment = provider === configured.provider ? configured.model : undefined;
  return Effect.succeed({
    provider,
    model:
      options.model ?? fromEnvironment ?? (provider === 'anthropic' ? DEFAULT_ANTHROPIC_MODEL : DEFAULT_OLLAMA_MODEL),
    endpoint: options.endpoint,
  });
};

/** Whether either Anthropic key variable is set, without reading the value anywhere it could print. */
export const hasAnthropicKey = (env: Record<string, string | undefined> = process.env): boolean =>
  Boolean(env.DX_ANTHROPIC_API_KEY) || Boolean(env.ANTHROPIC_API_KEY);

const START_OLLAMA = (selection: Selection): string =>
  `start it with \`ollama serve\` (and \`ollama pull ${selection.model}\`), ` +
  'or pass --provider anthropic with DX_ANTHROPIC_API_KEY set';

export type Availability = {
  readonly selection: Selection;
  /** One line for stderr when the selection changed or will not work. */
  readonly notice?: string;
};

/**
 * Settles the model once Ollama has been probed. An unreachable Ollama falls back to Anthropic only
 * when a key is present and the user named no provider, model or endpoint, since any of those says
 * what they asked for and a silent switch would override it.
 */
export const settle = (
  selection: Selection,
  options: { readonly reachable: boolean; readonly chosen: boolean; readonly hasKey: boolean },
): Availability => {
  if (selection.provider !== 'ollama' || options.reachable) {
    return { selection };
  }
  const endpoint = selection.endpoint ?? OLLAMA_ENDPOINT;
  if (!options.chosen && options.hasKey) {
    return {
      selection: { provider: 'anthropic', model: DEFAULT_ANTHROPIC_MODEL },
      notice: `Ollama is not reachable at ${endpoint}; using anthropic/${DEFAULT_ANTHROPIC_MODEL} because an Anthropic key is set.`,
    };
  }
  return {
    selection,
    notice: `Ollama is not reachable at ${endpoint}, so chat turns will fail: ${START_OLLAMA(selection)}.`,
  };
};

/** How long the startup probe waits; a local server answers in milliseconds or not at all. */
export const PROBE_TIMEOUT = Duration.seconds(2);

/** Whether an Ollama server answers under `endpoint`, which may carry a path prefix; any failure is "no". */
export const probe = (endpoint: string, timeout: Duration.Input = PROBE_TIMEOUT): Effect.Effect<boolean> =>
  Effect.tryPromise(() =>
    fetch(`${endpoint.replace(/\/+$/, '')}/api/version`, { signal: AbortSignal.timeout(Duration.toMillis(timeout)) }),
  ).pipe(
    Effect.map((response) => response.ok),
    Effect.orElseSucceed(() => false),
  );

/** Probes Ollama when it is selected, prints what was decided, and returns the model to run. */
export const ensureAvailable = (
  selection: Selection,
  options: { readonly chosen: boolean },
): Effect.Effect<Selection> =>
  Effect.gen(function* () {
    if (selection.provider !== 'ollama') {
      return selection;
    }
    const reachable = yield* probe(selection.endpoint ?? OLLAMA_ENDPOINT);
    const settled = settle(selection, { reachable, chosen: options.chosen, hasKey: hasAnthropicKey() });
    if (settled.notice !== undefined) {
      yield* Console.error(settled.notice);
    }
    return settled.selection;
  });

/** The route the Ollama dialect posts every turn to, which marks a transport failure as Ollama's. */
const OLLAMA_CHAT_PATH = '/api/chat';

/**
 * A failed model call in words a user can act on, or none when the failure is not the transport's.
 * The provider's own text ends in generic advice to "check your network connection", which says
 * nothing about the usual cause here: no Ollama running on this machine.
 */
export const explainFailure = (cause: unknown): string | undefined => {
  if (!AiError.isAiError(cause) || cause.reason._tag !== 'NetworkError') {
    return undefined;
  }
  const url = cause.reason.url;
  return url.endsWith(OLLAMA_CHAT_PATH)
    ? `Cannot reach Ollama at ${url.slice(0, -OLLAMA_CHAT_PATH.length)}: start it with \`ollama serve\`, or restart with --provider anthropic and DX_ANTHROPIC_API_KEY set.`
    : `Cannot reach the model at ${url || 'its endpoint'}: ${cause.reason.description ?? cause.reason.reason}.`;
};

/**
 * The model a design exploration runs on: Haiku in place of Anthropic's chat default, since the job
 * is a few short queries; a local Ollama model is used as it is, being the small option already.
 */
export const explorer = (selection: Selection): Selection =>
  selection.provider === 'anthropic' && selection.model === DEFAULT_ANTHROPIC_MODEL
    ? { ...selection, model: DEFAULT_EXPLORER_MODEL }
    : selection;
