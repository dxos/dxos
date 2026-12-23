//
// Copyright 2026 DXOS.org
//

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import * as Effect from 'effect/Effect';
import { beforeAll, describe, test } from 'vitest';

import { ProofingController } from './controller.ts';
import { TypoSpellChecker, spellingRule } from './spelling.ts';

const loadChecker = () => {
  const resolve = createRequire(import.meta.url).resolve;
  const read = (file: string) => readFileSync(resolve(`typo-js/dictionaries/en_US/${file}`), 'utf8');
  return new TypoSpellChecker({ aff: read('en_US.aff'), dic: read('en_US.dic') });
};

describe('spellingRule', () => {
  let checker: TypoSpellChecker;
  beforeAll(() => {
    checker = loadChecker();
  });

  const misspelled = async (markdown: string, ignore?: (word: string) => boolean) => {
    const controller = new ProofingController([spellingRule(checker, { ignore })]);
    const findings = await Effect.runPromise(controller.check(markdown));
    return findings.map((finding) => [finding.text, markdown.slice(finding.from, finding.to)]);
  };

  test('flags misspellings at their offsets', async ({ expect }) => {
    expect(await misspelled('I will recieve teh letter.')).toEqual([
      ['recieve', 'recieve'],
      ['teh', 'teh'],
    ]);
  });

  test('accepts known words, acronyms, inner capitals and possessives', async ({ expect }) => {
    expect(await misspelled("Receive the API call on an iPhone at Alice's x2 desk, don't wait.")).toEqual([]);
  });

  test('ignores words the user ignored', async ({ expect }) => {
    expect(await misspelled('Ask Burdon.', (word) => word === 'Burdon')).toEqual([]);
  });

  test('suggests corrections', async ({ expect }) => {
    expect(await Effect.runPromise(checker.suggest('recieve'))).toContain('receive');
  });
});
