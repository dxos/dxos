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

  test('a rule switched off while another is awaited does not run', async ({ expect }) => {
    let grammar = true;
    const spelling: Rule = {
      id: 'spelling',
      check: () =>
        Effect.sync(() => {
          grammar = false;
          return new Map();
        }),
    };
    // Counted where it is called, as what a deferred rule does runs later.
    let calls = 0;
    const deferred: Rule = {
      id: 'grammar',
      deferred: true,
      check: () => {
        calls++;
        return Effect.succeed(new Map());
      },
    };
    const controller = new ProofingController([spelling, deferred], {
      isEnabled: (id) => id !== 'grammar' || grammar,
    });
    await EffectEx.runPromise(controller.check('teh cat'));
    expect(calls).toBe(0);
  });

  test('a link finding suppresses an overlapping spelling finding', async ({ expect }) => {
    const controller = new ProofingController([wordRule('spelling', 'Burdon'), wordRule('link', 'Burdon')]);
    const findings = await EffectEx.runPromise(controller.check('Ask Burdon.'));
    expect(findings.map((finding) => finding.kind)).toEqual(['link']);
  });

  test('a link finding leaves an overlapping grammar finding', async ({ expect }) => {
    const controller = new ProofingController([wordRule('grammar', 'Burdon'), wordRule('link', 'Burdon')]);
    const findings = await EffectEx.runPromise(controller.check('Ask Burdon.'));
    expect(findings.map((finding) => finding.kind).sort()).toEqual(['grammar', 'link']);
  });

  test('a finding is not reused for a block whose masks it would cross', async ({ expect }) => {
    const rule: Rule = {
      id: 'grammar',
      check: (blocks) =>
        Effect.sync(
          () =>
            new Map(
              blocks
                .filter((block) => !block.masks)
                .map((block) => [block.key, [{ kind: 'grammar', from: 0, to: 12, text: block.text.slice(0, 12) }]]),
            ),
        ),
    };
    for (const markdown of ['They `x` was here.\n\nThey     was here.', 'They     was here.\n\nThey `x` was here.']) {
      const findings = await EffectEx.runPromise(new ProofingController([rule]).check(markdown));
      expect(findings).toHaveLength(1);
      expect(markdown.slice(findings[0].from, findings[0].to)).toBe('They     was');
    }
  });

  test('a block the rule could not judge is checked again', async ({ expect }) => {
    let answer = false;
    const checked: string[] = [];
    const rule: Rule = {
      id: 'spelling',
      check: (blocks) =>
        Effect.sync(() => {
          checked.push(...blocks.map((block) => block.text));
          return answer ? new Map(blocks.map((block) => [block.key, []])) : new Map();
        }),
    };
    const controller = new ProofingController([rule]);
    await EffectEx.runPromise(controller.check('Hello there.'));
    answer = true;
    await EffectEx.runPromise(controller.check('Hello there.'));
    await EffectEx.runPromise(controller.check('Hello there.'));
    expect(checked).toEqual(['Hello there.', 'Hello there.']);
  });

  test('a deferred rule settles on a document longer than its cache', async ({ expect }) => {
    let requests = 0;
    let refreshes = 0;
    const rule: Rule = {
      id: 'grammar',
      deferred: true,
      check: (blocks) =>
        Effect.sync(() => {
          requests++;
          return new Map(
            blocks.map((block) => [block.key, [{ kind: 'grammar', from: 0, to: 4, text: block.text.slice(0, 4) }]]),
          );
        }),
    };
    const controller = new ProofingController([rule], { onDeferred: () => refreshes++ });
    const markdown = Array.from({ length: 2_001 }, (_, index) => `Line number ${index} here.`).join('\n');
    await EffectEx.runPromise(controller.check(markdown));
    await expect.poll(() => refreshes).toBe(1);
    await EffectEx.runPromise(controller.check(markdown));
    const findings = await EffectEx.runPromise(controller.check(markdown));
    expect(requests).toBe(1);
    // The first line was evicted from the cache, and its finding still shows.
    expect(findings[0]).toMatchObject({ kind: 'grammar', from: 0, to: 4 });
    expect(findings).toHaveLength(2_001);
  });

  test('a deferred rule checks at most the blocks it can remember, once each', async ({ expect }) => {
    const sent: number[] = [];
    let refreshes = 0;
    const rule: Rule = {
      id: 'grammar',
      deferred: true,
      check: (blocks) =>
        Effect.sync(() => {
          sent.push(blocks.length);
          return new Map(blocks.map((block) => [block.key, []]));
        }),
    };
    const controller = new ProofingController([rule], { onDeferred: () => refreshes++ });
    const lines = Array.from({ length: 20_001 }, (_, index) => `Line number ${index} here.`);
    await EffectEx.runPromise(controller.check(lines.join('\n')));
    await expect.poll(() => refreshes).toBe(1);
    lines[0] = 'An edited first line.';
    await EffectEx.runPromise(controller.check(lines.join('\n')));
    await expect.poll(() => refreshes).toBe(2);
    await EffectEx.runPromise(controller.check(lines.join('\n')));
    expect(sent).toEqual([20_000, 1]);
  });

  test('a line added before the first blocks a deferred rule judges settles after one request', async ({ expect }) => {
    const sent: number[] = [];
    let refreshes = 0;
    const rule: Rule = {
      id: 'grammar',
      deferred: true,
      check: (blocks) =>
        Effect.sync(() => {
          sent.push(blocks.length);
          return new Map(blocks.map((block) => [block.key, []]));
        }),
    };
    const controller = new ProofingController([rule], { onDeferred: () => refreshes++ });
    const lines = Array.from({ length: 20_000 }, (_, index) => `Line number ${index} here.`);
    await EffectEx.runPromise(controller.check(lines.join('\n')));
    await expect.poll(() => refreshes).toBe(1);
    lines.unshift('A new first line.');
    await EffectEx.runPromise(controller.check(lines.join('\n')));
    await expect.poll(() => refreshes).toBe(2);
    await EffectEx.runPromise(controller.check(lines.join('\n')));
    await EffectEx.runPromise(controller.check(lines.join('\n')));
    expect(sent).toEqual([20_000, 1]);
  });
});
