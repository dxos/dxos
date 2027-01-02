//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';

import { DXN } from '@dxos/keys';

import * as Provider from './Provider.ts';

/** Characteristics of a model, which may differ between providers serving the same model. */
export type Characteristics = {
  /** Maximum context window, in tokens. */
  readonly contextWindow?: number;
  /** Maximum output tokens per response; when unset the provider's own default applies. */
  readonly maxTokens?: number;
  /** Accepts image input. */
  readonly image?: boolean;
  /** Accepts file/document input. */
  readonly documents?: boolean;
  /** Supports tool calling. */
  readonly tools?: boolean;
  /** Supports extended reasoning ("thinking"). */
  readonly thinking?: boolean;
};

/**
 * List price in USD per million tokens. Cache prices are optional: a model the catalog does not price
 * them for is charged its input price for cache tokens, an upper bound.
 */
export type Pricing = {
  readonly input: number;
  readonly output: number;
  readonly cacheRead?: number;
  readonly cacheWrite?: number;
};

/** Options applied when resolving a model: the subset of {@link Characteristics} a caller can toggle. */
export type Options = Pick<Characteristics, 'thinking'>;

/**
 * A model as served by a single provider. The same model `id` — a developer reverse-DNS DXN — may
 * be served by several providers, each with its own back-end name and characteristics; that shared
 * `id` is how equivalent models are recognised across providers. `(provider, id)` is the unique key.
 */
export type Model = {
  /** Canonical model identity: the developer's reverse-DNS DXN. */
  readonly id: DXN.DXN;
  /** The provider serving this model (a provider DXN). */
  readonly provider: DXN.DXN;
  /** Provider-specific name passed to the back-end (a pull tag or API model name). */
  readonly backend: string;
  /** Display label for pickers and presets. */
  readonly label: string;
  /** Characteristics, which may vary between providers serving the same model. */
  readonly characteristics?: Characteristics;
  /** List price on this provider; unset for local models and where the price is not known. */
  readonly pricing?: Pricing;
};

type MakeOptions = Omit<Model, 'id'>;

/**
 * Constructs a model from its developer-reverse-DNS NSID. The NSID is validated at compile time (its
 * final segment must be camelCase — no hyphens) and at runtime, mirroring {@link DXN.make}.
 */
export const make: {
  <Id extends string>(
    nsid: [DXN.Name<Id>] extends [never] ? `Invalid NSID "${Id}": final segment must be camelCase (no hyphens)` : Id,
    options: MakeOptions,
  ): Model;
} = (nsid: string, options: MakeOptions): Model => ({ id: DXN.make(nsid), ...options });

// Local models offered identically by the bundled sidecar (`built-in`), an external `ollama` server,
// and LM Studio — the same curated catalog, each provider serving it under its own back-end name
// (an Ollama pull tag vs an LM Studio model id). https://ollama.com/library https://lmstudio.ai/models
const LOCAL_MODELS = [
  {
    id: 'com.meta.model.llama-3-2-1b.instruct',
    label: 'Llama 3.2 1B',
    ollama: 'llama3.2:1b',
    lmStudio: 'llama-3.2-1b-instruct',
  },
  {
    id: 'com.meta.model.llama-3-2-3b.instruct',
    label: 'Llama 3.2 3B',
    ollama: 'llama3.2:3b',
    lmStudio: 'llama-3.2-3b-instruct',
  },
  { id: 'com.google.model.gemma-4-12b.default', label: 'Gemma 4 12B', ollama: 'gemma4:12b', lmStudio: 'gemma-4-12b' },
  { id: 'com.google.model.gemma-4-26b.default', label: 'Gemma 4 26B', ollama: 'gemma4:26b', lmStudio: 'gemma-4-26b' },
  {
    id: 'com.alibaba.model.qwen-2-5-7b.instruct',
    label: 'Qwen 2.5 7B',
    ollama: 'qwen2.5:7b',
    lmStudio: 'qwen2.5-7b-instruct',
  },
  {
    id: 'com.alibaba.model.qwen-2-5-32b.instruct',
    label: 'Qwen 2.5 32B',
    ollama: 'qwen2.5:32b',
    lmStudio: 'qwen2.5-32b-instruct',
  },
  // Qwen 3 (reasoning): emits chain-of-thought — higher latency, may need lenient JSON parsing.
  { id: 'com.alibaba.model.qwen-3-8b.default', label: 'Qwen 3 8B', ollama: 'qwen3:8b', lmStudio: 'qwen3-8b' },
  {
    id: 'com.alibaba.model.qwen-3-30b.default',
    label: 'Qwen 3 30B A3B',
    ollama: 'qwen3:30b',
    lmStudio: 'qwen3-30b-a3b',
  },
  {
    id: 'com.openai.model.gpt-oss-20b.default',
    label: 'GPT-OSS 20B',
    ollama: 'gpt-oss:20b',
    lmStudio: 'openai/gpt-oss-20b',
  },
] as const;

// Builds the local catalog for one provider, selecting that provider's back-end name per model.
const localModelsFor = (provider: DXN.DXN, backend: (model: (typeof LOCAL_MODELS)[number]) => string): Model[] =>
  LOCAL_MODELS.map((model) => make(model.id, { provider, backend: backend(model), label: model.label }));

//
// The models served through EDGE, named so a caller — an eval, a preset, a picker's default —
// binds the catalog entry itself rather than restating its DXN as a string.
//

// Adaptive thinking spends the same `maxTokens` as the reply, so a thinking model's ceiling leaves room for both: a turn
// that runs out mid-thought ends with no tool call and its reasoning is lost.
export const claudeOpus5: Model = make('com.anthropic.model.claude-opus-5.default', {
  provider: Provider.edge.id,
  backend: 'claude-opus-5',
  label: 'Claude Opus 5',
  characteristics: { contextWindow: 1_000_000, maxTokens: 64_000, thinking: true, tools: true },
  pricing: { input: 5, output: 25 },
});

export const claudeSonnet5: Model = make('com.anthropic.model.claude-sonnet-5.default', {
  provider: Provider.edge.id,
  backend: 'claude-sonnet-5',
  label: 'Claude Sonnet 5',
  characteristics: { contextWindow: 1_000_000, maxTokens: 64_000, thinking: true, tools: true },
  pricing: { input: 2, output: 10 },
});

export const claudeHaiku45: Model = make('com.anthropic.model.claude-haiku-4-5.default', {
  provider: Provider.edge.id,
  backend: 'claude-haiku-4-5',
  label: 'Claude Haiku 4.5',
  characteristics: { contextWindow: 200_000, maxTokens: 16_384, tools: true },
  pricing: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
});

export const claudeHaiku55: Model = make('com.anthropic.model.claude-haiku-5-5.default', {
  provider: Provider.edge.id,
  backend: 'claude-haiku-5-5',
  label: 'Claude Haiku 5.5',
  characteristics: { contextWindow: 1_000_000, maxTokens: 16_384, thinking: true, tools: true },
  // Prompts over 100K tokens are billed at $0.50 / $2.50; this catalog prices the short-prompt tier.
  pricing: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
});

export const deepseekV4Flash: Model = make('com.deepseek.model.deepseek-v4-flash.default', {
  provider: Provider.edge.id,
  backend: 'deepseek-v4-flash',
  label: 'DeepSeek V4 Flash',
  characteristics: { contextWindow: 128_000, thinking: true, tools: true },
});

export const deepseekV4Pro: Model = make('com.deepseek.model.deepseek-v4-pro.default', {
  provider: Provider.edge.id,
  backend: 'deepseek-v4-pro',
  label: 'DeepSeek V4 Pro',
  characteristics: { contextWindow: 128_000, thinking: true, tools: true },
});

export const gemini4Carbon: Model = make('com.google.model.gemini-4-carbon.default', {
  provider: Provider.edge.id,
  backend: 'google/gemini-4-carbon',
  label: 'Gemini 4 Carbon',
  characteristics: { contextWindow: 1_048_576, maxTokens: 64_000, image: true, thinking: true, tools: true },
  pricing: { input: 4, output: 20, cacheRead: 0.2 },
});

export const gemini4Neon: Model = make('com.google.model.gemini-4-neon.default', {
  provider: Provider.edge.id,
  backend: 'google/gemini-4-neon',
  label: 'Gemini 4 Neon',
  characteristics: { contextWindow: 1_048_576, maxTokens: 64_000, image: true, thinking: true, tools: true },
  pricing: { input: 3, output: 15, cacheRead: 0.15 },
});

export const geminiHelium: Model = make('com.google.model.gemini-helium.default', {
  provider: Provider.edge.id,
  backend: 'google/gemini-helium',
  label: 'Gemini Helium',
  characteristics: { contextWindow: 1_048_576, maxTokens: 64_000, image: true, thinking: true, tools: true },
  pricing: { input: 1.5, output: 7.5, cacheRead: 0.075 },
});

export const gemini35FlashLite: Model = make('com.google.model.gemini-3-5-flash-lite.default', {
  provider: Provider.edge.id,
  backend: 'google/gemini-3.5-flash-lite',
  label: 'Gemini 3.5 Flash-Lite',
  // Thinks minimally by default; `thinking` stays unset because opting out asks for low effort, which is more.
  characteristics: { contextWindow: 1_048_576, maxTokens: 64_000, image: true, tools: true },
  pricing: { input: 0.3, output: 2.5, cacheRead: 0.03 },
});

// Open-weight models on Cloudflare Workers AI, which EDGE reaches through AI Gateway's OpenAI-compatible endpoint;
// `@cf/` names the Workers AI back end. Prices are Workers AI's per-token list prices.

export const gptOss120b: Model = make('com.openai.model.gpt-oss-120b.default', {
  provider: Provider.edge.id,
  backend: '@cf/openai/gpt-oss-120b',
  label: 'gpt-oss 120B (Workers AI)',
  characteristics: { contextWindow: 128_000, maxTokens: 16_384, thinking: true, tools: true },
  pricing: { input: 0.35, output: 0.75 },
});

export const llama4Scout: Model = make('com.meta.model.llama-4-scout.instruct', {
  provider: Provider.edge.id,
  backend: '@cf/meta/llama-4-scout-17b-16e-instruct',
  label: 'Llama 4 Scout (Workers AI)',
  characteristics: { contextWindow: 131_000, maxTokens: 8_192, image: true, tools: true },
  pricing: { input: 0.27, output: 0.85 },
});

export const mistralSmall31: Model = make('ai.mistral.model.mistral-small-3-1.instruct', {
  provider: Provider.edge.id,
  backend: '@cf/mistralai/mistral-small-3.1-24b-instruct',
  label: 'Mistral Small 3.1 (Workers AI)',
  characteristics: { contextWindow: 128_000, maxTokens: 8_192, image: true, tools: true },
  pricing: { input: 0.351, output: 0.555 },
});

//
// Decision models, which answer typed questions rather than generating text, as served by each
// provider. All speak TypeSafe's System One wire. Distinct ids so `AiService.decisionModel(id)` picks
// the provider; not in `all`, which lists language models for pickers.
//

/** jev on TypeSafe's own API. */
export const typesafeJev: Model = make('ai.typesafe.model.jev.latest', {
  provider: Provider.typesafe.id,
  backend: 'jev-latest',
  label: 'Jev (TypeSafe)',
});

/**
 * jev on Cloudflare Workers AI (`typesafe/jev`). EDGE fronts it with the System One wire, so the
 * back-end name is the System One one.
 */
export const cloudflareJev: Model = make('com.cloudflare.model.typesafe-jev.default', {
  provider: Provider.workersAi.id,
  backend: 'jev-latest',
  label: 'Jev (Cloudflare Workers AI)',
});

/** Cloudflare's Clef (`@cf/cloudflare/clef`, https://blog.cloudflare.com/clef-decision-models/) on Workers AI. */
export const cloudflareClef: Model = make('com.cloudflare.model.clef.default', {
  provider: Provider.workersAi.id,
  backend: 'clef',
  label: 'Clef (Cloudflare Workers AI)',
  characteristics: { contextWindow: 64_000, image: true },
});

/** Clef's faster, smaller variant (`@cf/cloudflare/clef-flash`) on Workers AI. */
export const cloudflareClefFlash: Model = make('com.cloudflare.model.clef-flash.default', {
  provider: Provider.workersAi.id,
  backend: 'clef-flash',
  label: 'Clef Flash (Cloudflare Workers AI)',
  characteristics: { image: true },
});

/** Every decision model, for pickers. */
export const decisionModels: readonly Model[] = [typesafeJev, cloudflareJev, cloudflareClef, cloudflareClefFlash];

/**
 * Cloudflare's Clairic (`@cf/cloudflare/clairic`, https://developers.cloudflare.com/workers-ai/models/clairic/)
 * on Workers AI: an extraction model, answering typed fields (text spans, dates, numbers, estimates).
 */
export const cloudflareClairic: Model = make('com.cloudflare.model.clairic.default', {
  provider: Provider.workersAi.id,
  backend: 'clairic',
  label: 'Clairic (Cloudflare Workers AI)',
  characteristics: { contextWindow: 65_536, image: true },
});

/** Every extraction model, for pickers; not in `all`, which lists language models. */
export const extractionModels: readonly Model[] = [cloudflareClairic];

/**
 * Deepgram's Flux (`@cf/deepgram/flux`, https://developers.cloudflare.com/workers-ai/models/flux/) on Workers AI:
 * live speech only, and it decides when a speaker's turn is over.
 */
export const deepgramFlux: Model = make('com.deepgram.model.flux.default', {
  provider: Provider.workersAi.id,
  backend: '@cf/deepgram/flux',
  label: 'Deepgram Flux (Cloudflare Workers AI)',
});

/** Deepgram's Nova-3 (`@cf/deepgram/nova-3`, https://developers.cloudflare.com/workers-ai/models/nova-3/) on Workers AI. */
export const deepgramNova3: Model = make('com.deepgram.model.nova-3.default', {
  provider: Provider.workersAi.id,
  backend: '@cf/deepgram/nova-3',
  label: 'Deepgram Nova-3 (Cloudflare Workers AI)',
});

/** Every transcription model, for pickers; not in `all`, which lists language models. */
export const transcriptionModels: readonly Model[] = [deepgramFlux, deepgramNova3];

/** What live speech and whole recordings are transcribed with when the caller names no model. */
export const defaultTranscriptionModels = { live: deepgramFlux, file: deepgramNova3 } as const;

/**
 * Stands for whichever decision model the space is configured to use, so a consumer that has no reason
 * to pin one asks for this and follows the user's choice. Resolvers substitute it; it is not a model.
 */
export const defaultDecisionModel: DXN.DXN = DXN.make('org.dxos.model.decision.default');

/**
 * Curated model catalog. Each entry is a model AS SERVED BY ONE PROVIDER; the same `id` appearing
 * under multiple providers (e.g. `gptOss20b` via Ollama and LM Studio) is intentional — they are the
 * same model served by different back-ends. Local providers extend this set at runtime with
 * installed models tagged with the provider's id.
 */
export const all: readonly Model[] = [
  // Edge — Anthropic Claude via the DXOS edge intermediary.
  claudeOpus5,
  claudeSonnet5,
  claudeHaiku55,
  claudeHaiku45,

  // Edge — DeepSeek via the DXOS edge intermediary (OpenAI-compatible chat completions). Both V4
  // models serve thinking and non-thinking mode from one back-end name; the legacy `deepseek-chat`
  // and `deepseek-reasoner` names were discontinued on 2026-07-24.
  deepseekV4Flash,
  deepseekV4Pro,

  // Edge — Gemini via Vertex AI, through the DXOS edge intermediary (OpenAI-compatible chat
  // completions). Vertex names the model with its publisher prefix.
  gemini4Carbon,
  gemini4Neon,
  geminiHelium,
  gemini35FlashLite,

  // Workers AI open-weight models (`gptOss120b`, `llama4Scout`, `mistralSmall31`) are left out until EDGE serves them.

  // Local models — the same catalog served by the bundled sidecar, an external Ollama server, and
  // LM Studio, each under its own back-end name.
  ...localModelsFor(Provider.builtIn.id, (model) => model.ollama),
  ...localModelsFor(Provider.ollama.id, (model) => model.ollama),
  ...localModelsFor(Provider.lmStudio.id, (model) => model.lmStudio),

  // OpenAI (direct).
  // TODO(wittjosiah): Remove.
  make('com.openai.model.gpt-4o.default', {
    provider: Provider.openai.id,
    backend: 'gpt-4o',
    label: 'GPT-4o',
    characteristics: { contextWindow: 128_000 },
  }),
  make('com.openai.model.gpt-4o-mini.default', {
    provider: Provider.openai.id,
    backend: 'gpt-4o-mini',
    label: 'GPT-4o mini',
    characteristics: { contextWindow: 128_000 },
  }),
];

/**
 * The developer authority an id belongs to: the leading reverse-DNS segments of the NSID
 * (`com.deepseek.model.deepseek-v4-flash.default` → `com.deepseek`). A provider that fronts several
 * upstreams — `edge` serves Anthropic, DeepSeek and Gemini — has each resolver claim its own models by
 * this, so the catalog entry needs no separate marker.
 */
export const developer = (id: DXN.DXN): string => DXN.getName(id).split('.').slice(0, 2).join('.');

/** Models served by a given provider. */
export const forProvider = (provider: DXN.DXN): Model[] => all.filter((model) => model.provider === provider);

/** Every model EDGE serves over the AI protocol: the catalog's EDGE entries. */
export const servedOverProtocol = (): Model[] => forProvider(Provider.edge.id);

/** Look up a catalog model by provider and id; `undefined` when the id is not curated for the provider. */
export const get = (provider: DXN.DXN, id: DXN.DXN): Model | undefined =>
  all.find((model) => model.provider === provider && model.id === id);

/** All catalog entries for a model id, across every provider that serves it. */
export const byId = (id: DXN.DXN): Model[] => all.filter((model) => model.id === id);

/** How much a request to a model can hold, in tokens. */
export type Limits = Pick<Characteristics, 'contextWindow' | 'maxTokens'>;

/**
 * The context window assumed for a model whose own is not known: below every language model the catalog sizes, so a
 * request that fits it fits any of them.
 */
export const DEFAULT_CONTEXT_WINDOW = 100_000;

/**
 * The limits of a model: as the catalog states them for `provider`, else for any provider that serves the same model.
 * A model the catalog does not size (a local one, whose window is set where it runs) has no `contextWindow`.
 */
export const limits = (id: DXN.DXN, provider?: DXN.DXN): Limits => {
  const served = byId(id);
  const sized = [...served.filter((model) => model.provider === provider), ...served].find(
    (model) => model.characteristics?.contextWindow !== undefined,
  );
  return { contextWindow: sized?.characteristics?.contextWindow, maxTokens: sized?.characteristics?.maxTokens };
};

/**
 * The limits of the model that serves the requests made here, provided with the model itself (see
 * `AiService.languageModel`); empty where the model was provided without them.
 */
export const CurrentLimits = Context.Reference<Limits>('@dxos/ai/Model/CurrentLimits', { defaultValue: () => ({}) });

// Default model per provider, used when no explicit selection is configured.
export const DEFAULT_EDGE: DXN.DXN = DXN.make('com.anthropic.model.claude-sonnet-5.default');
export const DEFAULT_OLLAMA: DXN.DXN = DXN.make('com.meta.model.llama-3-2-1b.instruct');
export const DEFAULT_LMSTUDIO: DXN.DXN = DXN.make('com.meta.model.llama-3-2-3b.instruct');

/** Capability flags for a model. */
export type Capabilities = {
  cot?: boolean;
};

export interface Registry {
  getCapabilities(model: string): Capabilities | undefined;
}
