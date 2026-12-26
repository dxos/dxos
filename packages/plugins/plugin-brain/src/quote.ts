//
// Copyright 2026 DXOS.org
//

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What can stand between two words that are next to each other once formatting is left out: also a link's address. */
const BETWEEN = String.raw`(?:\]\([^)]*\)|\](?!\()|[^\p{L}\p{N}\]])+?`;

/** Finds a quote in markdown, whatever the formatting, case and spacing around its words. */
export const findQuote = (markdown: string, quote: string): { from: number; to: number } | undefined => {
  const words = quote.match(/[\p{L}\p{N}]+/gu);
  if (!words) {
    return undefined;
  }
  const match = new RegExp(words.map(escapeRegExp).join(BETWEEN), 'iu').exec(markdown);
  return match ? { from: match.index, to: match.index + match[0].length } : undefined;
};
