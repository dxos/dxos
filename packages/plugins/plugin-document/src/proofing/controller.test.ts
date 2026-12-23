//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { extractWords } from './blocks.ts';
import { ProofingController } from './controller.ts';
import { type Block, type Finding, type FindingKind, type Rule } from './types.ts';

/** Flags every occurrence of `word` and records the blocks it was asked to check. */
const wordRule = (id: FindingKind, word: string): Rule & { checked: string[] } => {
  const checked: string[] = [];
  return {
    id,
    checked,
    check: (blocks: readonly Block[]) =>
      Effect.sync(() => {
        checked.push(...blocks.map((block) => block.text));
        return new Map(
          blocks.map((block) => [
            block.key,
            extractWords(block)
              .filter((entry) => entry.text === word)
              .map((entry): Finding => ({ kind: id, from: entry.from, to: entry.to, text: entry.text })),
          ]),
        );
      }),
  };
};

describe('ProofingController', () => {
  test('re-checks only changed blocks', async ({ expect }) => {
    const rule = wordRule('spelling', 'teh');
    const controller = new ProofingController([rule]);
    const first = await EffectEx.runPromise(controller.check('teh cat\n\nthe dog'));
    expect(first.map(({ from, to }) => [from, to])).toEqual([[0, 3]]);
    expect(rule.checked).toEqual(['teh cat', 'the dog']);

    rule.checked.length = 0;
    const second = await EffectEx.runPromise(controller.check('teh cat\n\nteh dog'));
    expect(rule.checked).toEqual(['teh dog']);
    expect(second.map(({ from }) => from)).toEqual([0, 9]);
  });

  test('a moved block costs nothing and is reported at its new offset', async ({ expect }) => {
    const rule = wordRule('spelling', 'teh');
    const controller = new ProofingController([rule]);
    await EffectEx.runPromise(controller.check('teh cat'));
    rule.checked.length = 0;
    const findings = await EffectEx.runPromise(controller.check('New line.\nteh cat'));
    expect(rule.checked).toEqual(['New line.']);
    expect(findings[0].from).toBe(10);
  });

  test('invalidate clears one rule', async ({ expect }) => {
    const spelling = wordRule('spelling', 'teh');
    const link = wordRule('link', 'Alice');
    const controller = new ProofingController([spelling, link]);
    await EffectEx.runPromise(controller.check('Alice and teh'));
    spelling.checked.length = 0;
    link.checked.length = 0;
    controller.invalidate('link');
    await EffectEx.runPromise(controller.check('Alice and teh'));
    expect(spelling.checked).toEqual([]);
    expect(link.checked).toEqual(['Alice and teh']);
  });

  test('a check that spans an invalidate does not cache its stale results', async ({ expect }) => {
    let controller: ProofingController | undefined;
    let calls = 0;
    const rule: Rule = {
      id: 'link',
      check: (blocks) =>
        Effect.sync(() => {
          calls++;
          // The space's objects change while this check runs.
          controller?.invalidate('link');
          return new Map(blocks.map((block) => [block.key, []]));
        }),
    };
    controller = new ProofingController([rule]);
    await EffectEx.runPromise(controller.check('Alice'));
    await EffectEx.runPromise(controller.check('Alice'));
    expect(calls).toBe(2);
  });

  test('a link finding suppresses an overlapping spelling finding', async ({ expect }) => {
    const controller = new ProofingController([wordRule('spelling', 'Burdon'), wordRule('link', 'Burdon')]);
    const findings = await EffectEx.runPromise(controller.check('Ask Burdon.'));
    expect(findings.map((finding) => finding.kind)).toEqual(['link']);
  });
});
