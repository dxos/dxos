//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { extractBlocks } from './blocks.ts';
import { ProofingController } from './controller.ts';
import { type GrammarChecker, type GrammarIssue, grammarRule, locateIssues } from './grammar.ts';

const issue = (text: string, replacement: string): GrammarIssue => ({
  key: 'block',
  text,
  replacement,
  message: 'Agreement',
});

describe('locateIssues', () => {
  test('places issues by their text', ({ expect }) => {
    const findings = locateIssues({ text: 'They was here and they was there.' }, [
      issue('They was', 'They were'),
      issue('they was', 'they were'),
    ]);
    expect(findings.map(({ from, to, replacements }) => [from, to, replacements])).toEqual([
      [0, 8, ['They were']],
      [18, 26, ['they were']],
    ]);
  });

  test('drops text the block does not contain, unchanged replacements and overlaps', ({ expect }) => {
    const findings = locateIssues({ text: 'She go to school.' }, [
      issue('He go', 'He goes'),
      issue('She go', 'She go'),
      issue('She go', 'She goes'),
      issue('go to', 'goes to'),
    ]);
    expect(findings.map(({ text }) => text)).toEqual(['She go']);
  });

  test('drops text that occurs more than once, since its fix could land on the wrong one', ({ expect }) => {
    const findings = locateIssues({ text: 'The dog runs and the dogs runs.' }, [issue('runs', 'run')]);
    expect(findings).toEqual([]);
  });

  test('drops an issue that reaches into a masked span', ({ expect }) => {
    const block = extractBlocks('They `x` was here.')[0];
    expect(locateIssues(block, [issue('They     was', 'They     were')])).toEqual([]);
    expect(locateIssues(block, [issue('was here', 'were here')]).map(({ text }) => text)).toEqual(['was here']);
  });
});

describe('grammarRule', () => {
  /** Answers after the test lets it, and records what it was asked. */
  const deferredChecker = () => {
    const asked: string[][] = [];
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const checker: GrammarChecker = {
      check: (blocks) =>
        Effect.gen(function* () {
          asked.push(blocks.map(({ text }) => text));
          yield* Effect.promise(() => released);
          return blocks
            .filter(({ text }) => text.includes('was'))
            .map(({ key }) => ({ key, text: 'They was', replacement: 'They were', message: 'Agreement' }));
        }),
    };
    return { checker, asked, release: () => release() };
  };

  test('a deferred rule does not hold up the check, and its findings arrive on the next one', async ({ expect }) => {
    const { checker, asked, release } = deferredChecker();
    let settled = 0;
    const controller = new ProofingController([grammarRule(checker)], { onDeferred: () => settled++ });
    const text = 'They was here today.\n\nAll is well here.\n\nOk.';

    expect(await EffectEx.runPromise(controller.check(text))).toEqual([]);
    // A second check while the first is out does not ask again.
    await EffectEx.runPromise(controller.check(text));
    await expect.poll(() => asked).toEqual([['They was here today.', 'All is well here.']]);

    release();
    await expect.poll(() => settled).toBe(1);
    const findings = await EffectEx.runPromise(controller.check(text));
    expect(findings.map(({ kind, from, to }) => [kind, from, to])).toEqual([['grammar', 0, 8]]);
    expect(asked).toHaveLength(1);
  });
});
