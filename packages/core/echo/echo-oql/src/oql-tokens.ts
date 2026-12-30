//
// Copyright 2026 DXOS.org
//

import { type Stack } from '@lezer/lr';

import * as terms from './gen/oql.terms.ts';
import { KEYWORDS } from './lexer.ts';

const KEYWORD_TERMS = new Map<string, number>(KEYWORDS.map((word) => [word, terms[word]]));

/**
 * Lezer specializer: turns an identifier into its keyword term, in any letter case.
 */
export const keyword = (value: string, stack: Stack): number => {
  const term = KEYWORD_TERMS.get(value.toUpperCase());
  // `t.parent` and `p.count` are properties, so a keyword counts only where the grammar takes it.
  return term !== undefined && stack.canShift(term) ? term : -1;
};
