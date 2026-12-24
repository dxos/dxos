//
// Copyright 2026 DXOS.org
//

import type Typo from 'typo-js';

/** Suggesting grows steeply with length (seconds by 48 letters); no English word needs more than this. */
const MAX_SUGGEST_LENGTH = 24;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Corrections for a misspelled word, best first. The dictionary offers `Desperate` and `desperate` alike, so variants
 * that differ only in case are collapsed; a capitalized or all-caps word gets its corrections in the same case, and a
 * lower-case word keeps a capital only where the dictionary has no lower-case form (a proper noun).
 */
export const suggestCorrections = (typo: Typo, word: string, limit: number): string[] => {
  if (word.length > MAX_SUGGEST_LENGTH) {
    return [];
  }

  const upper = word.length > 1 && word === word.toUpperCase();
  const capital = !upper && word.charAt(0) === word.charAt(0).toUpperCase();
  const corrections = new Map<string, string>();
  // Case variants collapse, so ask for more than are shown.
  for (const suggestion of typo.suggest(word, limit * 2)) {
    const key = suggestion.toLowerCase();
    const cased = upper ? suggestion.toUpperCase() : capital ? capitalize(suggestion) : suggestion;
    const existing = corrections.get(key);
    // Prefer the form spelled the way the word was typed.
    if (existing === undefined || (!upper && !capital && cased === key)) {
      corrections.set(key, cased);
    }
  }

  return [...corrections.values()].slice(0, limit);
};
