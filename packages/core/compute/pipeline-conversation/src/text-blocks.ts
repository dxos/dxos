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
/** Starts with a property, which a rule at the top of a text does not. */
const FRONT_MATTER = /^---\n(?=[\w-]+\s*:)[\s\S]*?\n---(?:\n|$)/;
/** An address in angle brackets, or a tag; a comparison such as `<$5M` is neither. */
const TAG = /<(?:[a-z][a-z0-9+.-]*:[^<>\s]*|\/?[a-z][\w-]*(?:\s[^<>\n]*)?\/?)>/gi;

/**
 * The words of a line: a link's label without its address, and no emphasis, images, web addresses or HTML. A quote is
 * looked for in these words, and a model leaves the formatting out of one.
 */
const toProse = (line: string): string =>
  line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(TAG, ' ')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '')
    .replace(/(\*\*|~~|`)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/gu, '$1')
    .replace(/(?<![\p{L}\p{N}_])(__|_)(?=[^\s_])(.+?)(?<=[^\s_])\1(?![\p{L}\p{N}_])/gu, '$2')
    .trimEnd();

/**
 * The lines outside fenced code and front matter; fenced ones come out blank, so they still end a paragraph. A fence
 * that is not closed yet ends at the next blank line: someone is writing it, and what follows has not become code.
 */
const proseLines = (markdown: string): string[] => {
  const lines = markdown
    .replace(/\r\n/g, '\n')
    .replace(FRONT_MATTER, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n');
  const prose: string[] = [];
  while (prose.length < lines.length) {
    const start = prose.length;
    const fence = FENCE.exec(lines[start])?.[1];
    if (fence === undefined) {
      prose.push(toProse(lines[start]));
      continue;
    }
    const isClosing = (line: string) => {
      const match = FENCE.exec(line);
      return match !== null && match[1].startsWith(fence) && match[2].trim() === '';
    };
    const closing = lines.findIndex((line, index) => index > start && isClosing(line));
    const blank = lines.findIndex((line, index) => index > start && line.trim() === '');
    const end = closing >= 0 ? closing : blank >= 0 ? blank : lines.length - 1;
    prose.push(...lines.slice(start, end + 1).map(() => ''));
  }
  return prose;
};

const hasWords = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

/** Keeps the first of the blocks that say the same. */
const distinct = (blocks: readonly TextBlock[]): TextBlock[] =>
  [...new Map([...blocks].reverse().map((block) => [block.key, block])).values()].reverse();

/** A document's paragraphs, lists and tables, each under its headings. */
export const documentBlocks = (markdown: string): TextBlock[] => {
  const blocks: TextBlock[] = [];
  const headings: { level: number; text: string }[] = [];
  let lines: string[] = [];
  const flush = () => {
    const text = lines.join('\n').trim();
    if (hasWords(text)) {
      blocks.push({ key: text, text, path: headings.map(({ text }) => text) });
    }
    lines = [];
  };
  for (const line of proseLines(markdown)) {
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      while (headings.length > 0 && headings[headings.length - 1].level >= level) {
        headings.pop();
      }
      headings.push({ level, text: heading[2].trimEnd().replace(/\s#+$/, '').trimEnd() });
    } else if (line.trim() === '' || RULE.test(line)) {
      flush();
    } else {
      // A checkbox is not part of what an item says, so ticking it changes nothing.
      lines.push(line.replace(CHECKBOX, '$1'));
    }
  }
  flush();
  return distinct(blocks);
};

/** An outline's items, each under the items it is nested in, which are part of what a short item says. */
export const outlineBlocks = (markdown: string): TextBlock[] => {
  const items: { indent: number; text: string; path: string[] }[] = [];
  const open: { indent: number; text: string }[] = [];
  for (const line of proseLines(markdown)) {
    const item = ITEM.exec(line);
    if (item) {
      const indent = item[1].replace(/\t/g, '    ').length;
      while (open.length > 0 && open[open.length - 1].indent >= indent) {
        open.pop();
      }
      const entry = { indent, text: item[2].trim(), path: open.map(({ text }) => text) };
      items.push(entry);
      open.push(entry);
    } else if (line.trim() !== '' && items.length > 0) {
      const last = items[items.length - 1];
      last.text = `${last.text}\n${line.trim()}`;
    }
  }
  return distinct(
    items
      .filter(({ text }) => hasWords(text))
      .map(({ text, path }) => ({ key: JSON.stringify([...path, text]), text, path })),
  );
};
