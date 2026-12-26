//
// Copyright 2026 DXOS.org
//

/** A part of a text that is read on its own. */
export type TextBlock = {
  /** Identifies the block by what it says, since a block of text has no id. */
  readonly key: string;
  readonly text: string;
  /** What it is under, outermost first: a paragraph's headings, or the items an outline item is nested in. */
  readonly path: readonly string[];
};

const FENCE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(\S.*)$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/;
const CHECKBOX = /^(\s*(?:[-*+]|\d+[.)])\s+)\[[ xX]\]\s+/;
/** The markers a list can be written with, which are drawn alike. */
const BULLET = /^(\s*)[*+](?=\s)/;
const NUMBER = /^(\s*\d+)\)(?=\s)/;
/** Starts with a property, which a rule at the top of a text does not. */
const FRONT_MATTER = /^---\r?\n(?=[\w-]+\s*:)[\s\S]*?\n---(?:\r?\n|$)/;
/** An address in angle brackets, or a tag; a comparison such as `<$5M` is neither. */
const TAG = /<(?:[a-z][a-z0-9+.-]*:[^<>\s]*|\/?[a-z][\w-]*(?:\s[^<>\n]*)?\/?)>/gi;

/** Formatting with nothing to look for further on. */
type Single = { readonly pattern: RegExp; readonly replacement: string };

/**
 * Formatting from an opening mark to the next closing one, of which its label, what is between them or nothing is kept.
 * The two are separate patterns, as one for both would search the rest of the text again for each opening that has no
 * close.
 */
type Pair = {
  readonly open: RegExp;
  /** By what the opening's `mark` group is. */
  readonly close: Readonly<Record<string, RegExp>>;
  readonly keep: 'label' | 'content' | 'nothing';
};

const COMMENT: Pair = { open: /(?<mark><!--)/dg, close: { '<!--': /-->/g }, keep: 'nothing' };

/** What is not part of the words of a line. */
const FORMATTING: readonly (Single | Pair)[] = [
  { open: /!\[[^[\]]*(?<mark>\]\()/dg, close: { '](': /\)/g }, keep: 'nothing' },
  { open: /\[(?<label>[^[\]]*)(?<mark>\]\()/dg, close: { '](': /\)/g }, keep: 'label' },
  { pattern: TAG, replacement: ' ' },
  // The length of the scheme is limited, as each word of a dotted name could start one.
  { pattern: /\b[a-z][a-z0-9+.-]{0,31}:\/\/\S+/gi, replacement: '' },
  {
    open: /(?<mark>\*\*|~~|`)(?=\S)/dg,
    close: { '**': /(?<=\S)\*\*/g, '~~': /(?<=\S)~~/g, '`': /(?<=\S)`/g },
    keep: 'content',
  },
  {
    open: /(?<![\p{L}\p{N}*])(?<mark>\*)(?=[^\s*])/dgu,
    close: { '*': /(?<=[^\s*])\*(?![\p{L}\p{N}*])/gu },
    keep: 'content',
  },
  {
    open: /(?<![\p{L}\p{N}_])(?<mark>__|_)(?=[^\s_])/dgu,
    close: { __: /(?<=[^\s_])__(?![\p{L}\p{N}_])/gu, _: /(?<=[^\s_])_(?![\p{L}\p{N}_])/gu },
    keep: 'content',
  },
];

/** Text cut from another, with where each of its characters was there. */
type Mapped = { readonly text: string; readonly at: readonly number[] };

type Range = readonly [from: number, to: number];

/** What to cut, and what of it to keep. */
type Cut = { readonly range: Range; readonly kept?: Range; readonly replacement?: string };

const cutsOfPair = (text: string, { open, close, keep }: Pair): Cut[] => {
  const cuts: Cut[] = [];
  const unclosed = new Set<string>();
  open.lastIndex = 0;
  for (let match = open.exec(text); match; match = open.exec(text)) {
    const mark = match.groups?.mark ?? '';
    if (unclosed.has(mark)) {
      open.lastIndex = match.index + 1;
      continue;
    }
    const from = match.index + match[0].length;
    const closing = close[mark];
    // Emphasis is of something, while an address or a comment can be empty.
    closing.lastIndex = keep === 'content' ? from + 1 : from;
    const closed = closing.exec(text);
    if (!closed) {
      unclosed.add(mark);
      open.lastIndex = match.index + 1;
      continue;
    }
    const end = closed.index + closed[0].length;
    open.lastIndex = end;
    const kept: Range | undefined = keep === 'content' ? [from, closed.index] : match.indices?.groups?.label;
    cuts.push({ range: [match.index, end], kept });
  }
  return cuts;
};

const cutsOf = (text: string, formatting: Single | Pair): Cut[] =>
  'open' in formatting
    ? cutsOfPair(text, formatting)
    : Array.from(text.matchAll(formatting.pattern), (match) => ({
        range: [match.index, match.index + match[0].length],
        replacement: formatting.replacement,
      }));

const strip = (source: Mapped, formatting: Single | Pair): Mapped => {
  const cuts = cutsOf(source.text, formatting);
  if (cuts.length === 0) {
    return source;
  }
  let text = '';
  const at: number[] = [];
  const copy = (from: number, to: number) => {
    text += source.text.slice(from, to);
    for (let index = from; index < to; index++) {
      at.push(source.at[index]);
    }
  };
  let end = 0;
  for (const { range, kept, replacement = '' } of cuts) {
    copy(end, range[0]);
    end = range[1];
    if (kept) {
      copy(...kept);
    }
    for (const character of replacement) {
      text += character;
      at.push(source.at[range[0]]);
    }
  }
  copy(end, source.text.length);
  return { text, at };
};

/**
 * The words of a line: a link's label without its address, and no emphasis, images, web addresses or HTML. A quote is
 * looked for in these words, and a model leaves the formatting out of one.
 */
const toProse = (line: Mapped): Mapped => {
  const { text, at } = FORMATTING.reduce(strip, line);
  return { text: text.trimEnd(), at };
};

/**
 * The lines outside fenced code and front matter; fenced ones come out blank, so they still end a paragraph. A fence
 * that is not closed yet ends at the next blank line: someone is writing it, and what follows has not become code.
 */
const proseLines = (markdown: string): Mapped[] => {
  const start = FRONT_MATTER.exec(markdown)?.[0].length ?? 0;
  const lines = splitLines(
    [COMMENT, { pattern: /\r(?=\n)/g, replacement: '' }].reduce(strip, {
      text: markdown.slice(start),
      at: Array.from({ length: markdown.length - start }, (_, index) => start + index),
    }),
  );
  const fences = lines.map(({ text }) => FENCE.exec(text));
  const unclosed = new Set<string>();
  const endOfFence = (start: number, fence: string): number => {
    // Once for each kind of fence, as every one that is not closed would search the rest of the text again.
    if (!unclosed.has(fence)) {
      for (let index = start + 1; index < lines.length; index++) {
        const match = fences[index];
        if (match && match[1].startsWith(fence) && match[2].trim() === '') {
          return index;
        }
      }
      unclosed.add(fence);
    }
    let end = start + 1;
    while (end < lines.length && lines[end].text.trim() !== '') {
      end++;
    }
    return Math.min(end, lines.length - 1);
  };
  const prose: Mapped[] = [];
  while (prose.length < lines.length) {
    const fence = fences[prose.length]?.[1];
    if (fence === undefined) {
      prose.push(toProse(lines[prose.length]));
      continue;
    }
    const end = endOfFence(prose.length, fence);
    while (prose.length <= end) {
      prose.push({ text: '', at: [] });
    }
  }
  return prose;
};

const splitLines = ({ text, at }: Mapped): Mapped[] => {
  let start = 0;
  return text.split('\n').map((line) => {
    const from = start;
    start += line.length + 1;
    return { text: line, at: at.slice(from, from + line.length) };
  });
};

const hasWords = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

/** A block with the lines it is made of. */
type Parsed = TextBlock & { readonly lines: readonly Mapped[] };

/** Keeps the first of the blocks that say the same. */
const distinct = (blocks: readonly Parsed[]): Parsed[] =>
  [...new Map([...blocks].reverse().map((block) => [block.key, block])).values()].reverse();

const toBlock = ({ key, text, path }: Parsed): TextBlock => ({ key, text, path });

const parseDocument = (markdown: string): Parsed[] => {
  const blocks: Parsed[] = [];
  const headings: { level: number; text: string }[] = [];
  let lines: Mapped[] = [];
  const flush = () => {
    // Neither a checkbox nor the kind of marker is part of what an item says, so changing one changes nothing.
    const text = lines
      .map(({ text }) => text.replace(CHECKBOX, '$1').replace(BULLET, '$1-').replace(NUMBER, '$1.'))
      .join('\n')
      .trim();
    if (hasWords(text)) {
      blocks.push({ key: text, text, path: headings.map(({ text }) => text), lines });
    }
    lines = [];
  };
  for (const line of proseLines(markdown)) {
    const heading = HEADING.exec(line.text);
    if (heading) {
      flush();
      const level = heading[1].length;
      while (headings.length > 0 && headings[headings.length - 1].level >= level) {
        headings.pop();
      }
      headings.push({ level, text: heading[2].trimEnd().replace(/\s#+$/, '').trimEnd() });
    } else if (line.text.trim() === '' || RULE.test(line.text)) {
      flush();
    } else {
      lines.push(line);
    }
  }
  flush();
  return distinct(blocks);
};

const parseOutline = (markdown: string): Parsed[] => {
  const items: { indent: number; text: string; path: string[]; lines: Mapped[] }[] = [];
  const open: { indent: number; text: string }[] = [];
  for (const line of proseLines(markdown)) {
    const item = ITEM.exec(line.text);
    if (item) {
      const indent = item[1].replace(/\t/g, '    ').length;
      while (open.length > 0 && open[open.length - 1].indent >= indent) {
        open.pop();
      }
      const entry = { indent, text: item[2].trim(), path: open.map(({ text }) => text), lines: [line] };
      items.push(entry);
      open.push(entry);
    } else if (line.text.trim() !== '' && items.length > 0) {
      const last = items[items.length - 1];
      last.text = `${last.text}\n${line.text.trim()}`;
      last.lines.push(line);
    }
  }
  return distinct(
    items
      .filter(({ text }) => hasWords(text))
      .map(({ text, path, lines }) => ({ key: JSON.stringify([...path, text]), text, path, lines })),
  );
};

/** A document's paragraphs, lists and tables, each under its headings. */
export const documentBlocks = (markdown: string): TextBlock[] => parseDocument(markdown).map(toBlock);

/** An outline's items, each under the items it is nested in, which are part of what a short item says. */
export const outlineBlocks = (markdown: string): TextBlock[] => parseOutline(markdown).map(toBlock);

export type FindQuoteOptions = {
  /** Whether the markdown is an outline rather than a document. */
  readonly outline: boolean;
  /** The block it was read from. */
  readonly key: string;
  readonly quote?: string;
};

/**
 * Where markdown holds a quote, whatever the formatting, case and spacing of its words. Looked for only in the block it
 * was read from, as others may say the same; the whole block when it does not hold the quote.
 */
export const findQuote = (
  markdown: string,
  { outline, key, quote = '' }: FindQuoteOptions,
): { readonly from: number; readonly to: number } | undefined => {
  const block = (outline ? parseOutline : parseDocument)(markdown).find((block) => block.key === key);
  if (!block) {
    return undefined;
  }
  // The line breaks stand for no character of their own, and no match starts or ends at one.
  const text = block.lines.map(({ text }) => text).join('\n');
  const at = block.lines.flatMap(({ text, at }) => [...at.slice(0, text.length), -1]);
  const range = matchWords(text, quote) ?? matchWords(text, text);
  return range && { from: at[range.from], to: at[range.to - 1] + 1 };
};

/** The first run of whole words in `text` that are those of `quote`. */
const matchWords = (text: string, quote: string) => {
  const words = quote.match(/[\p{L}\p{N}]+/gu);
  const match =
    words && new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'iu').exec(text);
  return match ? { from: match.index, to: match.index + match[0].length } : undefined;
};
