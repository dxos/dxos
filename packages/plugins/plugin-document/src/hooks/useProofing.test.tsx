//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react';
import * as Effect from 'effect/Effect';
import { describe, test, vi } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { type Markdown } from '#types';

import { type GrammarChecker, type SpellChecker } from '../proofing/index.ts';
import { useProofing } from './useProofing.ts';

const TEXT = 'We recieve it, she go home.';

const checker: SpellChecker = {
  check: (words) => Effect.succeed(words.map((word) => word !== 'recieve')),
  suggest: () => Effect.succeed(['receive']),
};

const grammar: GrammarChecker = {
  check: (blocks) =>
    Effect.succeed(blocks.map(({ key }) => ({ key, text: 'she go', message: 'Agreement', replacement: 'she goes' }))),
};

describe('useProofing', () => {
  test('spelling and grammar switch separately, without a new editor extension', async ({ expect }) => {
    const { result, rerender } = renderHook((checks: Markdown.Checks) => useProofing({ checker, grammar, checks }), {
      initialProps: { spelling: true, links: true, grammar: true },
    });
    const { options } = result.current;
    const kinds = async () => (await EffectEx.runPromise(options.controller.check(TEXT))).map(({ kind }) => kind);
    await vi.waitFor(async () => expect(await kinds()).toEqual(['spelling', 'grammar']));

    const refreshed = vi.fn();
    options.refresh.on(refreshed);
    rerender({ spelling: false, links: true, grammar: true });
    expect(refreshed).toHaveBeenCalled();
    expect(await kinds()).toEqual(['grammar']);

    rerender({ spelling: true, links: true, grammar: false });
    expect(await kinds()).toEqual(['spelling']);
    expect(result.current.options).toBe(options);
  });
});
