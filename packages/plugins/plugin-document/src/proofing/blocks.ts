//
// Copyright 2026 DXOS.org
//

import { type Block, type Range, type Word } from './types.ts';

// A code span: a run of backticks closed by a run of the same length, within one paragraph.
const CODE_SPAN = /(?<!`)(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g;

// Inline spans whose text is not prose. Order matters: links are masked before the URLs inside them.
const INLINE_MASKS: readonly RegExp[] = [
  // Inline links and images, label included: a linked label is already resolved.
  /!?\[[^\]\n]*\]\([^)\n]*\)/g,
  // Full and collapsed reference links, and link definitions.
  /!?\[[^\]\n]*\]\[[^\]\n]*\]/g,
  /^\s{0,3}\[[^\]\n]+\]:.*$/g,
  // Autolinks and HTML tags.
  /<[^>\n]+>/g,
  // Bare URLs and email addresses.
  /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi,
  /\S+@\S+\.\S+/g,
];

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const DEFINITION = /^\s{0,3}\[([^\]\n]+)\]:/;
const SHORTCUT_REFERENCE = /!?\[([^\]\n]+)\](?![[(])/g;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
// A heading, quote or thematic break: it can start without a blank line before it, and ends a paragraph.
const INTERRUPT = /^\s*(?:#{1,6}(?:\s|$)|>|([-*_])(?:\s*\1){2,}\s*$)/;

/** The visual column after `text`, a tab advancing to the next multiple of four. */
const columnAfter = (text: string): number => {
  let column = 0;
  for (const char of text) {
    column = char === '\t' ? column + 4 - (column % 4) : column + 1;
  }
  return column;
};

/** The column a line's text starts at. */
const indentOf = (text: string): number => columnAfter(/^[ \t]*/.exec(text)?.[0] ?? '');

// A token that starts with a letter; letters, marks, digits and inner apostrophes continue it.
const TOKEN = /(?<![\p{L}\p{M}\p{N}])\p{L}[\p{L}\p{M}\p{N}'’]*/gu;
const DIGIT = /\p{N}/u;

const blank = (match: string): string => match.replace(/[^\n]/g, ' ');

const label = (text: string): string => text.trim().replace(/\s+/g, ' ').toLowerCase();

/** The ranges where the masked text no longer reads the original. */
const maskedRanges = (original: string, masked: string): Range[] => {
  const ranges: Range[] = [];
  for (let index = 0; index < original.length; index++) {
    if (original[index] !== masked[index]) {
      const last = ranges.at(-1);
      if (last && last.to === index) {
        last.to = index + 1;
      } else {
        ranges.push({ from: index, to: index + 1 });
      }
    }
  }
  return ranges;
};

type Line = { from: number; text: string; prose: boolean };

/**
 * Marks the lines that can hold prose. Fenced code, indented code and front matter cannot; an indented line is code
 * only where it does not continue a paragraph, and inside a list item only when indented four past the item's text.
 */
const classifyLines = (markdown: string): Line[] => {
  const lines: Line[] = [];
  let offset = 0;
  let fence: string | undefined;
  let frontMatter = markdown.split('\n', 1)[0]?.trim() === '---';
  // The columns the text of each enclosing list item starts at, innermost last.
  const lists: number[] = [];
  let previous = { blank: true, code: false };
  markdown.split('\n').forEach((text, index) => {
    const line: Line = { from: offset, text, prose: false };
    offset += text.length + 1;
    lines.push(line);
    const isBlank = text.trim().length === 0;
    if (frontMatter) {
      if (index > 0 && /^(---|\.\.\.)\s*$/.test(text)) {
        frontMatter = false;
      }
      return;
    }

    const indent = indentOf(text);
    const leave = () => {
      while (lists.length > 0 && (lists.at(-1) ?? 0) > indent) {
        lists.pop();
      }
    };

    const match = FENCE.exec(text);
    if (fence) {
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length) {
        fence = undefined;
        // A closed fence ends its block, so an indented line straight after it is code, as after a blank line.
        previous = { blank: true, code: false };
      }
      return;
    }
    if (match) {
      // A fence indented less than an item's text ends that item, as a heading does.
      leave();
      fence = match[1];
      previous = { blank: false, code: false };
      return;
    }

    // A line indented less than an item's text leaves that item after a blank line or when it starts its own block;
    // a lazy paragraph line does not.
    if (!isBlank && (previous.blank || INTERRUPT.test(text))) {
      leave();
    }
    const code = !isBlank && indent >= (lists.at(-1) ?? 0) + 4 && (previous.blank || previous.code);
    const item = code ? null : LIST_ITEM.exec(text);
    if (item) {
      leave();
      lists.push(columnAfter(item[0]));
    }
    line.prose = !isBlank && !code;
    previous = { blank: isBlank, code: code || (isBlank && previous.code) };
  });

  return lines;
};

/** Masks code spans paragraph by paragraph, since a span may cross a line break but not a blank line. */
const maskCodeSpans = (lines: Line[]): string[] => {
  const masked = lines.map((line) => line.text);
  let start = 0;
  while (start < lines.length) {
    if (!lines[start].prose) {
      start++;
      continue;
    }
    let end = start;
    while (end < lines.length && lines[end].prose) {
      end++;
    }
    const paragraph = lines
      .slice(start, end)
      .map((line) => line.text)
      .join('\n')
      .replace(CODE_SPAN, blank);
    paragraph.split('\n').forEach((text, index) => (masked[start + index] = text));
    start = end;
  }

  return masked;
};

/**
 * Splits markdown into the lines that hold prose, with non-prose spans masked. Code and front matter are left out; a
 * line is the unit the proofing pass caches, so an edit re-checks only the lines it touched.
 */
export const extractBlocks = (markdown: string): Block[] => {
  const lines = classifyLines(markdown);
  // Only prose defines a reference: a definition inside a code example is not one.
  const definitions = new Set(
    lines.flatMap((line) => {
      const match = line.prose ? DEFINITION.exec(line.text) : null;
      return match ? [label(match[1])] : [];
    }),
  );

  const withoutCode = maskCodeSpans(lines);
  return lines.flatMap((line, index): Block[] => {
    if (!line.prose) {
      return [];
    }
    const text = INLINE_MASKS.reduce((masked, pattern) => masked.replace(pattern, blank), withoutCode[index]).replace(
      SHORTCUT_REFERENCE,
      (match, name: string) => (definitions.has(label(name)) ? blank(match) : match),
    );
    if (text.trim().length === 0) {
      return [];
    }
    const masks = maskedRanges(line.text, text);
    if (masks.length === 0) {
      return [{ key: text, from: line.from, text }];
    }
    // Blocks with the same text but different masks share no findings, since a fix must not reach into a mask.
    const key = `${text}\u0000${masks.map(({ from, to }) => `${from}-${to}`).join(',')}`;
    return [{ key, from: line.from, text, masks }];
  });
};

/**
 * The words of a block; apostrophes inside a word are kept (`don't`), trailing ones are not. A token with a digit in it
 * (`v2`, `mp3s`) is an identifier, not a word, so it is left out whole.
 */
export const extractWords = (block: Pick<Block, 'text'>): Word[] =>
  Array.from(block.text.matchAll(TOKEN))
    .filter((match) => !DIGIT.test(match[0]))
    .map((match) => {
      const text = match[0].replace(/['’]+$/, '');
      return { from: match.index, to: match.index + text.length, text };
    });
