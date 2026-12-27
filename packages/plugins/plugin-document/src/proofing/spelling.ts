//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import Typo from 'typo-js';

import { extractWords } from './blocks.ts';
import { suggestCorrections } from './suggest.ts';
import { type Block, type Finding, type Rule } from './types.ts';

/** How many corrections a misspelled word offers. */
export const MAX_SUGGESTIONS = 5;

/** A dictionary: which words are known, and what a misspelled word may have meant. */
export interface SpellChecker {
  /** Whether each word is spelled correctly, or `undefined` when the dictionary could not judge them. */
  check(words: readonly string[]): Effect.Effect<boolean[] | undefined>;
  /** Corrections for a misspelled word, best first. */
  suggest(word: string, limit?: number): Effect.Effect<string[]>;
}

/** The en_US Hunspell dictionary from its affix and word files. */
export class TypoSpellChecker implements SpellChecker {
  readonly #typo: Typo;

  constructor({ aff, dic }: { aff: string; dic: string }) {
    this.#typo = new Typo('en_US', aff, dic);
  }

  checkSync(word: string): boolean {
    return this.#typo.check(word);
  }

  suggestSync(word: string, limit = MAX_SUGGESTIONS): string[] {
    return suggestCorrections(this.#typo, word, limit);
  }

  check(words: readonly string[]): Effect.Effect<boolean[]> {
    return Effect.sync(() => words.map((word) => this.checkSync(word)));
  }

  suggest(word: string, limit?: number): Effect.Effect<string[]> {
    return Effect.sync(() => this.suggestSync(word, limit));
  }
}

/**
 * Whether a word is outside what a dictionary judges: single letters, acronyms, and identifiers with inner capitals
 * (`iPhone`, `camelCase`), which are names more often than mistakes.
 */
const isExempt = (word: string): boolean =>
  word.length < 2 || (word.length <= 6 && word === word.toUpperCase()) || /\p{Ll}\p{Lu}/u.test(word);

/** The form of a word to look up: typographic apostrophes as ASCII, possessive `'s` removed. */
const normalize = (word: string): string => word.replace(/’/g, "'").replace(/'s$/i, '');

export type SpellingRuleOptions = {
  /** Words the user added to their dictionary or ignored. */
  ignore?: (word: string) => boolean;
};

/** Flags words the dictionary does not know. */
export const spellingRule = (checker: SpellChecker, { ignore }: SpellingRuleOptions = {}): Rule => ({
  id: 'spelling',
  check: (blocks: readonly Block[]) =>
    Effect.gen(function* () {
      const candidates = blocks.flatMap((block) =>
        extractWords(block)
          .map((word) => ({ block, word, lookup: normalize(word.text) }))
          .filter(({ lookup }) => !isExempt(lookup) && !ignore?.(lookup)),
      );

      // One round trip for the distinct words of every block.
      const distinct = [...new Set(candidates.map(({ lookup }) => lookup))];
      const known = yield* checker.check(distinct);
      if (!known) {
        // No entry for a block leaves it uncached, so it is checked again once the dictionary answers.
        return new Map<string, Finding[]>();
      }
      const misspelled = new Set(distinct.filter((_, index) => !known[index]));

      const results = new Map<string, Finding[]>(blocks.map((block) => [block.key, []]));
      for (const { block, word, lookup } of candidates) {
        if (misspelled.has(lookup)) {
          results.get(block.key)?.push({ kind: 'spelling', from: word.from, to: word.to, text: word.text });
        }
      }

      return results;
    }),
});
