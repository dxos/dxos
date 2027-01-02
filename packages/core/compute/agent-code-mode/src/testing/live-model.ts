//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { AiModelResolver, type AiService, AiUsage, Model } from '@dxos/ai';
import { EdgeResolver } from '@dxos/ai/protocol';
import { ChatCompletionsAdapter, GeminiResolver } from '@dxos/ai/resolvers';
import { AiServiceTestingPreset } from '@dxos/ai/testing';
import { EdgeAiHttpClient, EdgeHttpClient, createEphemeralEdgeIdentity } from '@dxos/edge-client';
import { DXN } from '@dxos/keys';

//
// The models the live tests of this package run against. They spend money, so they are off by default:
//
//   DX_RUN_MANUAL_TESTS=1 moon run agent-code-mode:test --force -- src/prompt-cache.manual.test.ts
//   DX_RUN_MANUAL_TESTS=1 moon run agent-code-mode:test --force -- src/summary-facts.test.ts
//
// DX_LIVE_PROVIDER picks who answers:
//
//   anthropic (default)  Claude at Anthropic itself, with the key in DX_ANTHROPIC_API_KEY.
//   edge                 Gemini, the model Composer's coding agent uses, through EDGE. Each run creates one throwaway
//                        identity on EDGE preview, from a key made in the test process and never stored. DX_EDGE_URL
//                        points it at another EDGE; the app's path passes only against one that reports Gemini's cached
//                        tokens (dxos/edge, ai-service SPEC.mdl D-15).
//
// DX_LIVE_MODEL names another model of that provider, such as com.anthropic.model.claude-haiku-5-5.default.
//

/** A provider to run live tests against. */
export type LiveModel = {
  readonly model: DXN.DXN;
  /** The ways to reach the model, each a path of its own to test. */
  readonly services: readonly { readonly name: string; readonly service: Layer.Layer<AiService.AiService> }[];
  /** What is wrong with the cache in a run of calls that each continue the one before; empty when it works. */
  readonly cacheFaults: (calls: readonly AiUsage.Call[]) => readonly string[];
};

/** All the input of a call: read from the cache, written to it, and neither. */
export const inputOf = ({ inputTokens, cacheReadTokens = 0, cacheWriteTokens = 0 }: AiUsage.Call): number =>
  inputTokens + cacheReadTokens + cacheWriteTokens;

/** Anthropic caches up to the marker on the last message, so a request reads all of the one before it but a few tokens. */
const MIN_REREAD = 0.95;

const anthropic = (model: DXN.DXN): LiveModel => ({
  model,
  services: [{ name: 'Anthropic', service: AiServiceTestingPreset('direct').pipe(Layer.orDie) }],
  cacheFaults: (calls) =>
    calls.slice(1).flatMap((call, index) => {
      const before = inputOf(calls[index]);
      const read = call.cacheReadTokens ?? 0;
      return read >= before * MIN_REREAD ? [] : [`request ${index + 2} read ${read} of the ${before} before it`];
    }),
});

/**
 * The least share of input the later requests of a conversation read from Google's cache, taken together. Google
 * recomputes the last 2,050 tokens of every request, so of 11-17k prompts a working cache served 83%. A broken prefix
 * serves at most the system prompt, or nothing. Requests are judged together because caching is best effort: Google may
 * drop one entry, and one miss in the five or more requests still leaves the share above this.
 */
const MIN_CACHED_SHARE = 0.45;

/** One signed EDGE client for the process, so that a run creates one identity, and none unless EDGE is asked. */
let edgeClient: Promise<EdgeHttpClient> | undefined;
const getEdgeClient = () =>
  (edgeClient ??= createEphemeralEdgeIdentity().then((identity) => {
    const client = new EdgeHttpClient(process.env.DX_EDGE_URL ?? 'https://preview.dxos.network');
    client.setIdentity(identity);
    return client;
  }));

const edgeHttpClient = (service: 'protocol' | 'vertex') =>
  Layer.unwrap(
    Effect.promise(getEdgeClient).pipe(Effect.map((client) => EdgeAiHttpClient.layer(() => client, { service }))),
  );

/** The service Composer uses: EDGE's AI protocol. */
const appService = AiModelResolver.buildAiService.pipe(
  Layer.provide(EdgeResolver.make()),
  Layer.provide(edgeHttpClient('protocol')),
);

/** Gemini over EDGE's raw Vertex route, which answers with Google's own usage, whatever EDGE's mapping makes of it. */
const googleUsage = AiModelResolver.buildAiService.pipe(
  Layer.provide(GeminiResolver.make()),
  Layer.provide(
    ChatCompletionsAdapter.clientLayer({
      baseUrl: 'http://edge.internal',
      apiFormat: 'openai',
      provider: 'vertex',
      streamUsage: true,
    }),
  ),
  Layer.provide(edgeHttpClient('vertex')),
);

const edge = (model: DXN.DXN): LiveModel => ({
  model,
  services: [
    { name: "the app's path", service: appService },
    { name: "Google's own usage", service: googleUsage },
  ],
  cacheFaults: (calls) => {
    // The first request has nothing to read from.
    const later = calls.slice(1);
    const read = later.reduce((sum, call) => sum + (call.cacheReadTokens ?? 0), 0);
    const input = later.reduce((sum, call) => sum + inputOf(call), 0);
    return read > input * MIN_CACHED_SHARE ? [] : [`the later requests read ${read} of ${input}`];
  },
});

const select = (): LiveModel => {
  const provider = process.env.DX_LIVE_PROVIDER ?? 'anthropic';
  const name = process.env.DX_LIVE_MODEL;
  switch (provider) {
    case 'anthropic':
      return anthropic(name === undefined ? Model.claudeSonnet5.id : DXN.make(name));
    case 'edge':
      return edge(name === undefined ? Model.gemini4Carbon.id : DXN.make(name));
    default:
      throw new Error(`DX_LIVE_PROVIDER is "${provider}"; it can be "anthropic" or "edge".`);
  }
};

/** The provider and model this run asks. */
export const live: LiveModel = select();
