//
// Copyright 2026 DXOS.org
//

import type * as Protocol from '../workspace/Protocol.ts';

/**
 * A comparison as the `compare` URL parameter spells it, so the changes view is a link:
 * `pr:1618`, `worktree`, `worktree:main`, or `main...feature`.
 */

export const COMPARE_PARAM = 'compare';

export const formatCompare = (comparison: Protocol.Comparison): string => {
  switch (comparison._tag) {
    case 'Pull':
      return `pr:${comparison.number}`;
    case 'Worktree':
      return comparison.base ? `worktree:${comparison.base}` : 'worktree';
    case 'Refs':
      return `${comparison.base}...${comparison.head}`;
  }
};

export const parseCompare = (value: string | null | undefined): Protocol.Comparison | undefined => {
  if (!value) {
    return undefined;
  }
  const pull = /^(?:pr:|#)?(\d+)$/.exec(value);
  if (pull) {
    return { _tag: 'Pull', number: Number(pull[1]) };
  }
  if (value === 'worktree') {
    return { _tag: 'Worktree' };
  }
  if (value.startsWith('worktree:')) {
    const base = value.slice('worktree:'.length);
    return base ? { _tag: 'Worktree', base } : { _tag: 'Worktree' };
  }
  const [base, head, ...rest] = value.split('...');
  return base && head && rest.length === 0 ? { _tag: 'Refs', base, head } : undefined;
};

/** The comparison the page's URL names, if any. */
export const compareFromUrl = (): Protocol.Comparison | undefined =>
  parseCompare(new URLSearchParams(window.location.search).get(COMPARE_PARAM));

/** Writes the comparison into the URL without a history entry, or removes it when the full tree is shown. */
export const compareToUrl = (comparison: Protocol.Comparison | undefined): void => {
  const url = new URL(window.location.href);
  if (comparison) {
    url.searchParams.set(COMPARE_PARAM, formatCompare(comparison));
  } else {
    url.searchParams.delete(COMPARE_PARAM);
  }
  window.history.replaceState(window.history.state, '', url);
};
