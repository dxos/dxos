//
// Copyright 2025 DXOS.org
//

import { parsimmon as P } from './parsimmon.ts';

/**
 * Parsed block.
 */
export type StreamBlock =
  | {
      type: 'tag';
      tag: string;
      attributes?: Record<string, string>;
      content: StreamBlock[];
      closing?: boolean;
      selfClosing?: boolean;
      /** The tag as the source spells it; for a block, its opening tag. */
      source: string;
      /** The matching closing tag as the source spells it, once it has been observed. */
      closingSource?: string;
    }
  | { type: 'text'; content: string }
  | { type: 'json'; disposition?: string; content: string };

type TagBlock = Extract<StreamBlock, { type: 'tag' }>;

/**
 * The tags to recognize, each with the tags it may contain. Every other tag is text.
 */
export type TagGrammar = Readonly<Record<string, readonly string[]>>;

/** Code that the scanner is inside of, as opened by a run of backticks. */
type CodeSpan = { ticks: number; fence: boolean; firstLine: boolean };

const attribute: P.Parser<[string, string]> = P.seq(
  P.regexp(/[a-zA-Z_][a-zA-Z0-9_-]*/),
  P.string('=').trim(P.optWhitespace),
  P.alt(
    P.regexp(/"[^"]*"/).map((s) => s.slice(1, -1)),
    P.regexp(/'[^']*'/).map((s) => s.slice(1, -1)),
  ),
).map(([name, _, value]) => [name, value]);

const tagName = P.regexp(/[a-zA-Z_][a-zA-Z0-9_-]*/);

type ParsedTag = Omit<TagBlock, 'source'>;

const openingTag: P.Parser<ParsedTag> = P.seqMap(
  P.string('<'),
  tagName,
  P.optWhitespace.then(attribute).many(),
  P.optWhitespace.then(P.alt(P.string('/>'), P.string('>'))),
  (_, tag, attributes, end) => ({
    type: 'tag',
    tag,
    attributes: Object.fromEntries(attributes),
    content: [],
    ...(end === '/>' ? { selfClosing: true } : {}),
  }),
);

const closingTag: P.Parser<ParsedTag> = P.seqMap(
  //
  P.string('</'),
  tagName,
  P.string('>'),
  (_, tag) => ({
    type: 'tag',
    tag,
    content: [],
    closing: true,
  }),
);

/** A tag at the start of the input, with its length. */
const leadingTag = P.seqMap(P.alt(openingTag, closingTag), P.index, P.all, (tag, end) => ({ tag, length: end.offset }));

/** The input ends inside of a tag: in its name, or anywhere after it. */
const INCOMPLETE_TAG =
  /^<(?:\/?|\/?([a-zA-Z_][a-zA-Z0-9_-]*)(\s*[a-zA-Z_][a-zA-Z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'))*(\s*\/|\s*(?:[a-zA-Z_][a-zA-Z0-9_-]*\s*(?:=\s*(?:"[^"]*|'[^']*)?)?)?))$/;

/** What may precede a code fence on its line: indentation, quote markers and a list marker. */
const FENCE_PREFIX = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?$/;

/**
 * Permissive streaming transformer that processes mixed content (plain text and XML fragments) from the AI service.
 * Recognizes only the tags of its grammar, and not in Markdown code; all other input comes through verbatim as text.
 */
export class StreamTransform {
  readonly #grammar: TagGrammar;

  /** Input that is not decided yet: it may be the start of a tag. */
  #buffer = '';
  /** Names of the open tags, outermost first. */
  #open: string[] = [];
  #code: CodeSpan | undefined;
  /** The current line up to the scan position. */
  #line = '';

  constructor(grammar: TagGrammar) {
    this.#grammar = grammar;
  }

  /**
   * Adds a chunk of the source and returns the blocks it completes. Keeps back an ending that may be part of a tag.
   */
  transform(chunk: string): StreamBlock[] {
    this.#buffer += chunk;
    return this.#scan(false);
  }

  /**
   * Ends the source: returns what was kept back, and forgets the open tags.
   */
  flush(): StreamBlock[] {
    const blocks = this.#scan(true);
    this.#open = [];
    this.#code = undefined;
    this.#line = '';
    return blocks;
  }

  #scan(final: boolean): StreamBlock[] {
    const blocks: StreamBlock[] = [];
    let position = 0;

    const pushText = (length: number) => {
      const content = this.#buffer.slice(position, position + length);
      position += length;
      const newline = content.lastIndexOf('\n');
      if (newline === -1) {
        this.#line += content;
      } else {
        this.#line = content.slice(newline + 1);
        if (this.#code?.fence) {
          this.#code.firstLine = false;
        } else {
          this.#code = undefined;
        }
      }

      const last = blocks.at(-1);
      if (last?.type === 'text') {
        last.content += content;
      } else {
        blocks.push({ type: 'text', content });
      }
    };

    while (position < this.#buffer.length) {
      const rest = this.#buffer.slice(position);
      const plain = rest.search(/[<`]/);
      if (plain !== 0) {
        pushText(plain === -1 ? rest.length : plain);
        continue;
      }

      if (rest[0] === '`') {
        const ticks = countTicks(rest);
        if (ticks === rest.length && !final) {
          break;
        }
        this.#code = nextCodeSpan(this.#code, ticks, this.#line);
        pushText(ticks);
        continue;
      }

      const tag = this.#matchTag(rest, final);
      if (tag === 'incomplete') {
        break;
      }
      if (!tag) {
        pushText(1);
        continue;
      }

      if (tag.closing) {
        this.#open.pop();
      } else if (!tag.selfClosing) {
        this.#open.push(tag.tag);
      }
      this.#code = undefined;
      this.#line = '';
      position += tag.source.length;
      blocks.push(tag);
    }

    this.#buffer = this.#buffer.slice(position);
    return blocks;
  }

  /**
   * The tag of the grammar that the input starts with, or `incomplete` if only more input can tell.
   */
  #matchTag(input: string, final: boolean): TagBlock | 'incomplete' | undefined {
    const parsed = leadingTag.parse(input);
    if (!parsed.status) {
      return !final && INCOMPLETE_TAG.test(input) && this.#isTagPrefix(input) ? 'incomplete' : undefined;
    }

    const { tag, length } = parsed.value;
    if (tag.closing) {
      if (tag.tag !== this.#open.at(-1)) {
        return undefined;
      }
    } else if (!this.#allowed().includes(tag.tag)) {
      return undefined;
    } else if (this.#code) {
      const inCode = isInCode(this.#code, input.slice(length), final);
      if (inCode !== false) {
        return inCode === undefined ? 'incomplete' : undefined;
      }
    }

    // Whitespace after an element separates it from what follows, and is not content.
    const spacing = tag.closing || tag.selfClosing ? (/^\s*/.exec(input.slice(length))?.[0].length ?? 0) : 0;
    return { ...tag, source: input.slice(0, length + spacing) };
  }

  /** Whether an incomplete tag can still become one that is recognized here. */
  #isTagPrefix(input: string): boolean {
    if (input === '<') {
      return true;
    }
    const [prefix = '', slash, name = ''] = /^<(\/?)([a-zA-Z0-9_-]*)/.exec(input) ?? [];
    const nameEnded = input.length > prefix.length;
    return (slash ? this.#open.slice(-1) : this.#allowed()).some((candidate) =>
      nameEnded ? !slash && candidate === name : candidate.startsWith(name),
    );
  }

  /** Tags that may open at the scan position. */
  #allowed(): readonly string[] {
    const parent = this.#open.at(-1);
    if (parent === undefined) {
      return Object.keys(this.#grammar);
    }
    return this.#open.length === 1 ? this.#grammar[parent] : [];
  }
}

const countTicks = (input: string): number => /^`*/.exec(input)?.[0].length ?? 0;

/**
 * The code that the scanner is inside of after a run of backticks.
 */
const nextCodeSpan = (code: CodeSpan | undefined, ticks: number, line: string): CodeSpan | undefined => {
  if (!code) {
    return { ticks, fence: ticks >= 3 && FENCE_PREFIX.test(line), firstLine: true };
  }
  if (code.fence && !code.firstLine) {
    return ticks >= code.ticks && FENCE_PREFIX.test(line) ? undefined : code;
  }
  // Backticks on the opening line of a fence make it an inline span.
  return ticks === code.ticks ? undefined : { ...code, fence: false };
};

/**
 * Whether the scan position is in code: an inline span needs a closing run on its line, or its backticks are text. Returns `undefined` if only more input can tell.
 */
const isInCode = (code: CodeSpan, following: string, final: boolean): boolean | undefined => {
  if (code.fence) {
    return true;
  }
  const newline = following.indexOf('\n');
  const line = newline === -1 ? following : following.slice(0, newline);
  const lineEnded = newline !== -1 || final;
  for (const run of line.matchAll(/`+/g)) {
    if (run[0].length === code.ticks && (lineEnded || run.index + run[0].length < line.length)) {
      return true;
    }
  }
  return lineEnded ? false : undefined;
};
