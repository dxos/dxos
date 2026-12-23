//
// Copyright 2026 DXOS.org
//

import { type Block, type Word } from './types.ts';

// Inline spans whose text is not prose. Order matters: links are masked before the URLs inside them.
const INLINE_MASKS: readonly RegExp[] = [
  // Code spans, with any run of backticks as the fence.
  /(`+)[^`]*?\1/g,
  // Inline links and images, label included: a linked label is already resolved.
  /!?\[[^\]\n]*\]\([^)\n]*\)/g,
  // Reference links and link definitions.
  /!?\[[^\]\n]*\]\[[^\]\n]*\]/g,
  /^\s{0,3}\[[^\]\n]+\]:.*$/g,
  // Autolinks and HTML tags.
  /<[^>\n]+>/g,
  // Bare URLs and email addresses.
  /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi,
  /\S+@\S+\.\S+/g,
];

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

const WORD = /\p{L}[\p{L}\p{M}'’]*/gu;

const mask = (text: string): string =>
  INLINE_MASKS.reduce((masked, pattern) => masked.replace(pattern, (match) => ' '.repeat(match.length)), text);

/**
 * Splits markdown into the lines that hold prose, with non-prose spans masked. Fenced code and front matter are left
 * out; a line is the unit the proofing pass caches, so an edit re-checks only the lines it touched.
 */
export const extractBlocks = (markdown: string): Block[] => {
  const blocks: Block[] = [];
  const lines = markdown.split('\n');
  let offset = 0;
  let fence: string | undefined;
  let frontMatter = lines[0]?.trim() === '---';
  lines.forEach((line, index) => {
    const from = offset;
    offset += line.length + 1;
    if (frontMatter) {
      if (index > 0 && /^(---|\.\.\.)\s*$/.test(line)) {
        frontMatter = false;
      }
      return;
    }

    const match = FENCE.exec(line);
    if (fence) {
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length) {
        fence = undefined;
      }
      return;
    }
    if (match) {
      fence = match[1];
      return;
    }

    const text = mask(line);
    if (text.trim().length > 0) {
      blocks.push({ key: text, from, text });
    }
  });

  return blocks;
};

/** The words of a block; apostrophes inside a word are kept (`don't`), trailing ones are not. */
export const extractWords = (block: Pick<Block, 'text'>): Word[] =>
  Array.from(block.text.matchAll(WORD), (match) => {
    const text = match[0].replace(/['’]+$/, '');
    return { from: match.index, to: match.index + text.length, text };
  });
