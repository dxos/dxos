//
// Copyright 2026 DXOS.org
//

import { type Node, type Plot } from 'wordgard/doc';

import { fromMarkdown } from './parse.ts';
import { toMarkdown } from './serialize.ts';

/** The markdown of one top-level block. */
const blockMarkdown = (doc: Plot.Doc, block: Node): string => toMarkdown(doc.schema.doc([block])).markdown;

/**
 * The document `markdown` describes, keeping every top-level block of `original` whose markdown is unchanged, so an edit
 * through the markdown view loses formatting markdown cannot hold (colour, alignment) only in the blocks it touched.
 * Blocks are paired by the longest common subsequence of their markdown.
 */
export const mergeMarkdown = (original: Plot.Doc, markdown: string): Plot.Doc => {
  const parsed = fromMarkdown(markdown, original.schema);
  const before = original.content.map((block) => blockMarkdown(original, block));
  const after = parsed.content.map((block) => blockMarkdown(parsed, block));

  // lengths[i][j]: the longest common subsequence of before[i..] and after[j..].
  const lengths = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      lengths[i][j] =
        before[i] === after[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  const content: Node[] = [];
  let i = 0;
  let j = 0;
  while (j < after.length) {
    if (i < before.length && before[i] === after[j]) {
      content.push(original.content[i]);
      i++;
      j++;
    } else if (i < before.length && lengths[i + 1][j] >= lengths[i][j + 1]) {
      i++;
    } else {
      content.push(parsed.content[j]);
      j++;
    }
  }

  return original.schema.doc(content.length > 0 ? content : parsed.content);
};
