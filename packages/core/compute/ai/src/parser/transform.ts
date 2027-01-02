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

/** Code that the scanner is inside of. */
type CodeSpan = {
  /** The run of backticks or tildes that opened it. */
  marker: string;
  /** The runs of backticks since then, of other lengths: one of them opens the span if nothing closes the first. */
  runs: string[];
  fence: boolean;
  /** Whether the scan position is still on the line that opened it. */
  firstLine: boolean;
  /** Whether it is known to be closed further on, so that no other tag in it has to look for its end again. */
  settled?: boolean;
};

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

/** What may precede an opening fence on its line: indentation, quote markers and a list marker. */
const FENCE_PREFIX = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?$/;

/** A line without text, or what precedes a closing fence on its line: indentation and quote markers. */
const BLANK = /^[\s>]*$/;

/** A heading, which is a paragraph of one line. */
const HEADING = /^[\s>]*#{1,6}(?:\s|$)/;

/** The start of a heading or a list item, which ends the paragraph before it. */
const BLOCK_START = /^[\s>]*(?:#{1,6}|[-*+]|\d+[.)])[ \t]/;

/** A rule or the underline of a heading, which ends the paragraph before it. */
const RULE = /^[\s>]*(?:=+|-+|\*{3,}|_[ \t]*_[ \t]*_[ \t_]*)\s*$/;

/**
 * A run of backticks, or the end of a paragraph, as far as code spans need it: a blank line, or a line that starts a
 * heading, a list item or a fence, or that is a rule.
 */
const RUN_OR_PARAGRAPH_END =
  /`+|\n[ \t>]*(?:\r?\n|#{1,6}\s|(?:[-*+]|\d+[.)])[ \t]|`{3,}|~{3,}|(?:=+|-+|\*{3,}|_[ \t]*_[ \t]*_[ \t_]*)[ \t]*\r?\n)/g;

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
      const [first, ...lines] = content.split('\n');
      this.#line += first;
      for (const line of lines) {
        this.#endLine();
        this.#line = line;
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
      const plain = rest.search(/[<`~]/);
      if (plain !== 0) {
        pushText(plain === -1 ? rest.length : plain);
        continue;
      }

      this.#endSpanBeforeBlock();

      const marker = /^(?:`+|~+)/.exec(rest)?.[0];
      if (marker) {
        const following = rest.slice(marker.length);
        const code = following || final ? nextCodeSpan(this.#code, marker, this.#line, following, final) : 'incomplete';
        if (code === 'incomplete') {
          break;
        }
        this.#code = code;
        pushText(marker.length);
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
      // What follows a tag may open a fence like the start of a line, but stays in the heading that the tag is in.
      this.#line = HEADING.test(this.#line) && !tag.source.includes('\n') ? '# ' : '';
      position += tag.source.length;
      blocks.push(tag);
    }

    this.#buffer = this.#buffer.slice(position);
    return blocks;
  }

  /** A heading or a list item ends the paragraph before it, and so the code span that it left open. */
  #endSpanBeforeBlock(): void {
    if (this.#code && !this.#code.fence && !this.#code.firstLine && BLOCK_START.test(this.#line)) {
      this.#code = undefined;
    }
  }

  /** A fence outlives its lines, a code span only those of its paragraph. */
  #endLine(): void {
    this.#endSpanBeforeBlock();
    if (this.#code && !this.#code.fence && [BLANK, HEADING, RULE].some((pattern) => pattern.test(this.#line))) {
      this.#code = undefined;
    } else if (this.#code) {
      this.#code.firstLine = false;
    }
  }

  /**
   * The tag of the grammar that the input starts with, or `incomplete` if only more input can tell.
   */
  #matchTag(input: string, final: boolean): TagBlock | 'incomplete' | undefined {
    const parsed = leadingTag.parse(input);
    if (!parsed.status) {
      // The name is checked first: the pattern takes quadratic time on a long name that is no tag's.
      return !final && this.#isTagPrefix(input) && INCOMPLETE_TAG.test(input) ? 'incomplete' : undefined;
    }

    const { tag, length } = parsed.value;
    if (tag.closing ? tag.tag !== this.#open.at(-1) : !this.#allowed().includes(tag.tag)) {
      return undefined;
    }
    if (this.#code?.settled) {
      return undefined;
    }
    if (this.#code) {
      const following = input.slice(length);
      const code = this.#code.fence
        ? settleFence(this.#code, following, { closing: tag.closing, final })
        : settleSpan(this.#code, this.#line, following, final);
      if (code === 'incomplete') {
        return 'incomplete';
      }
      this.#code = code && { ...code, settled: !code.fence || tag.closing };
      if (code) {
        return undefined;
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

/**
 * The code that the scanner is inside of after a run of backticks or tildes, or `incomplete` if only more input can tell.
 */
const nextCodeSpan = (
  code: CodeSpan | undefined,
  marker: string,
  line: string,
  following: string,
  final: boolean,
): CodeSpan | 'incomplete' | undefined => {
  const backticks = marker[0] === '`';
  if (code?.fence && !code.firstLine) {
    if (marker[0] !== code.marker[0] || marker.length < code.marker.length || !BLANK.test(line)) {
      return code;
    }
    const behind = following.replace(/^[ \t]*/, '');
    if (!final && (behind === '' || behind === '\r')) {
      return 'incomplete';
    }
    return /^(?:\r?\n|$)/.test(behind) ? undefined : code;
  }
  if (code?.fence) {
    // Backticks on the line that opens a fence of backticks make it an inline span.
    const inline = backticks && code.marker[0] === '`';
    if (!inline) {
      return code;
    }
    return marker === code.marker ? undefined : { ...code, runs: [marker], fence: false, settled: false };
  }
  if (marker.length >= 3 && FENCE_PREFIX.test(line)) {
    return { marker, runs: [], fence: true, firstLine: true };
  }
  if (!backticks) {
    return code;
  }
  if (!code) {
    return { marker, runs: [], fence: false, firstLine: true };
  }
  if (marker === code.marker) {
    return undefined;
  }
  // In place: a copy per run would make a long paragraph take quadratic time.
  if (!code.settled) {
    code.runs.push(marker);
  }
  return code;
};

/**
 * The fence that a tag is in, if any: a closing tag ends one that is never closed. `incomplete` if only more input can
 * tell.
 */
const settleFence = (
  code: CodeSpan,
  following: string,
  { closing = false, final }: { closing?: boolean; final: boolean },
): CodeSpan | 'incomplete' | undefined =>
  !closing || isFenceClosed(code, following, final) ? code : final ? undefined : 'incomplete';

/**
 * The code span that a tag is in, if any: backticks that no equal run follows in the paragraph are text, and the next
 * run after them may open the span instead. `incomplete` if only more input can tell.
 */
const settleSpan = (
  code: CodeSpan,
  line: string,
  following: string,
  final: boolean,
): CodeSpan | 'incomplete' | undefined => {
  const paragraph = HEADING.test(line) ? following.split('\n', 1)[0] : following;
  const ended = final || paragraph.length < following.length;
  const runs = [code.marker, ...code.runs];
  let opener = 0;
  while (opener < runs.length) {
    const marker = runs[opener];
    const closer = runs.indexOf(marker, opener + 1);
    if (closer !== -1) {
      opener = closer + 1;
      continue;
    }
    const closed = isSpanClosed(marker, paragraph, ended);
    if (closed === 'incomplete') {
      return 'incomplete';
    }
    if (closed) {
      // Without the runs that turned out to be text, so the next tag does not search the paragraph for them again.
      return opener === 0 ? code : { ...code, marker, runs: runs.slice(opener + 1) };
    }
    opener++;
  }
  return undefined;
};

/** Whether an equal run follows in the paragraph; reads no further than that run. */
const isSpanClosed = (marker: string, following: string, ended: boolean): boolean | 'incomplete' => {
  for (const { 0: match, index } of following.matchAll(RUN_OR_PARAGRAPH_END)) {
    if (match[0] === '\n') {
      return false;
    }
    if (match === marker && (ended || index + match.length < following.length)) {
      return true;
    }
  }
  return ended ? false : 'incomplete';
};

/** Whether the input so far closes a fence. */
const isFenceClosed = ({ marker, firstLine }: CodeSpan, following: string, final: boolean): boolean => {
  const lines = following.split('\n');
  const isMarker = (run: string) => run[0] === marker[0] && run.length >= marker.length;
  // The rest of the current line cannot close a fence, unless it makes the fence an inline span.
  const [current] = lines;
  if (
    firstLine &&
    marker[0] === '`' &&
    [...current.matchAll(/`+/g)].some(([run]) => run === marker) &&
    (final || lines.length > 1)
  ) {
    return true;
  }
  return lines.some((line, index) => {
    const run = /^[\s>]*(`+|~+)\s*$/.exec(line)?.[1];
    return index > 0 && run !== undefined && isMarker(run) && (final || index < lines.length - 1);
  });
};
