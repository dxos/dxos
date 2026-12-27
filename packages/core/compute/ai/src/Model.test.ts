//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { DXN } from '@dxos/keys';

import * as Model from './Model.ts';
import * as Provider from './Provider.ts';

describe('Model catalog', () => {
  test('developer reads the authority off an id', () => {
    expect(Model.developer(DXN.make('com.deepseek.model.deepseek-v4-flash.default'))).toBe('com.deepseek');
    expect(Model.developer(DXN.make('com.anthropic.model.claude-opus-5.default'))).toBe('com.anthropic');
  });

  test('anthropic, deepseek and google edge models are disjoint and non-empty', () => {
    const edgeModels = Model.forProvider(Provider.edge.id);
    const anthropic = edgeModels.filter((model) => Model.developer(model.id) === 'com.anthropic');
    const deepseek = edgeModels.filter((model) => Model.developer(model.id) === 'com.deepseek');
    const google = edgeModels.filter((model) => Model.developer(model.id) === 'com.google');

    expect(anthropic.length).toBeGreaterThan(0);
    expect(deepseek.length).toBeGreaterThan(0);
    expect(google.length).toBeGreaterThan(0);
  });

  test('Workers AI chat models are kept out of the catalog', () => {
    const ids = new Set(Model.all.map((model) => model.id));
    for (const model of [Model.gptOss120b, Model.llama4Scout, Model.mistralSmall31]) {
      expect(ids.has(model.id)).toBe(false);
    }
    expect(Model.forProvider(Provider.edge.id).some((model) => model.backend.startsWith('@cf/'))).toBe(false);
    expect(Model.servedOverProtocol()).toEqual(Model.forProvider(Provider.edge.id));
  });

  test('google edge entries name the Vertex publisher', () => {
    // EDGE's Vertex route rejects any `model` without the `google/` publisher prefix.
    const backends = Model.forProvider(Provider.edge.id)
      .filter((model) => Model.developer(model.id) === 'com.google')
      .map((model) => model.backend);

    for (const backend of backends) {
      expect(backend).toMatch(/^google\/gemini-/);
    }
  });

  test('deepseek entries use the V4 back-end names', () => {
    // `deepseek-chat` / `deepseek-reasoner` were discontinued on 2026-07-24; the back-end name is
    // sent verbatim as `model`, so a stale one fails at the provider rather than at build time.
    const backends = Model.forProvider(Provider.edge.id)
      .filter((model) => Model.developer(model.id) === 'com.deepseek')
      .map((model) => model.backend);

    expect(backends).not.toContain('deepseek-chat');
    expect(backends).not.toContain('deepseek-reasoner');
    for (const backend of backends) {
      expect(backend).toMatch(/^deepseek-v[0-9]/);
    }
  });

  test('a provider serves each model id at most once', () => {
    const seen = new Set<string>();
    for (const model of Model.all) {
      const key = `${model.provider}::${model.id}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  test('the default edge model is in the catalog', () => {
    expect(Model.get(Provider.edge.id, Model.DEFAULT_EDGE)).toBeDefined();
  });
});

describe('Model limits', () => {
  test('a model has the limits the catalog states, whichever provider is asked', () => {
    const { id } = Model.gemini4Carbon;
    expect(Model.limits(id, Provider.edge.id)).toEqual({ contextWindow: 1_048_576, maxTokens: 64_000 });
    expect(Model.limits(id)).toEqual(Model.limits(id, Provider.edge.id));
    expect(Model.limits(id, Provider.ollama.id).contextWindow).toBe(1_048_576);
    expect(Model.limits(DXN.make('com.example.model.unknown')).contextWindow).toBeUndefined();
  });

  test('every model EDGE serves has a known window, and the assumed one is below all of them', () => {
    for (const { id, provider } of Model.servedOverProtocol()) {
      expect(Model.limits(id, provider).contextWindow, id).toBeGreaterThan(Model.DEFAULT_CONTEXT_WINDOW);
    }
  });
});
