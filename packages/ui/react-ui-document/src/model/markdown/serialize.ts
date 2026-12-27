//
// Copyright 2026 DXOS.org
//

import { type Node, Plot } from 'wordgard/doc';
import { Alignment, Code, CodeBlockLanguage, Emphasis, ImageAlt, Link, Strikethrough, Strong } from 'wordgard/types';

import { ObjectLabel } from '../objects.ts';
import { Frontmatter, TaskItem } from '../schema.ts';

/**
 * Where a piece of the document lands in its markdown view. `view` is an offset into the markdown, `stored` an index
 * into the Automerge text (`positionToIndex` space). A text run has equal lengths and both sides advance together; an
 * object link, embed or image is one stored character (its leaf marker) drawn as its whole `[label](url)`.
 */
export type OffsetRun = { view: number; viewLength: number; stored: number; storedLength: number };

/** A document's markdown view and where each of its text runs came from. */
export type MarkdownView = { markdown: string; runs: OffsetRun[] };

const raw = (markdown: string): MarkdownView => ({ markdown, runs: [] });

/** The chunks one after another. */
const concat = (chunks: readonly MarkdownView[]): MarkdownView => {
  let markdown = '';
  const runs: OffsetRun[] = [];
  for (const chunk of chunks) {
    for (const run of chunk.runs) {
      runs.push({ ...run, view: run.view + markdown.length });
    }
    markdown += chunk.markdown;
  }
  return { markdown, runs };
};

/** The chunks with a separator between each pair; `separator` sees the chunks either side. */
const join = (chunks: readonly MarkdownView[], separator: string | ((index: number) => string)): MarkdownView =>
  concat(
    chunks.flatMap((chunk, index) =>
      index === 0 ? [chunk] : [raw(typeof separator === 'string' ? separator : separator(index)), chunk],
    ),
  );

/**
 * Each line of the chunk prefixed: `first` on its first line, `rest` on the others, and `rest` without trailing
 * spaces on an empty line. No run spans a newline (text never holds one), so each run moves by its line's prefixes.
 */
const indent = (chunk: MarkdownView, first: string, rest: string): MarkdownView => {
  const blank = rest.trimEnd();
  const lines = chunk.markdown.split('\n');
  const starts: { offset: number; added: number }[] = [];
  let offset = 0;
  let added = 0;
  const markdown = lines
    .map((line, index) => {
      const prefix = index === 0 ? first : line.length === 0 ? blank : rest;
      added += prefix.length;
      starts.push({ offset, added });
      offset += line.length + 1;
      return prefix + line;
    })
    .join('\n');
  const shiftOf = (view: number) => starts.findLast((start) => start.offset <= view)?.added ?? 0;
  return { markdown, runs: chunk.runs.map((run) => ({ ...run, view: run.view + shiftOf(run.view) })) };
};

/** Builds a chunk, recording a run for every character of document text it writes. */
class Writer {
  markdown = '';
  readonly runs: OffsetRun[] = [];

  raw(text: string): void {
    this.markdown += text;
  }

  /** One character of document text, at `stored`. */
  char(char: string, stored: number): void {
    const last = this.runs.at(-1);
    if (
      last &&
      last.viewLength === last.storedLength &&
      last.view + last.viewLength === this.markdown.length &&
      last.stored + last.storedLength === stored
    ) {
      last.viewLength += char.length;
      last.storedLength += char.length;
    } else {
      this.runs.push({ view: this.markdown.length, viewLength: char.length, stored, storedLength: char.length });
    }
    this.markdown += char;
  }

  /** A leaf drawn as `text`, at `stored`. */
  atom(text: string, stored: number): void {
    this.runs.push({ view: this.markdown.length, viewLength: text.length, stored, storedLength: 1 });
    this.markdown += text;
  }

  get atLineStart(): boolean {
    return this.markdown.length === 0 || this.markdown.endsWith('\n');
  }

  get line(): string {
    return this.markdown.slice(this.markdown.lastIndexOf('\n') + 1);
  }

  view(): MarkdownView {
    return { markdown: this.markdown, runs: this.runs };
  }
}

const isWord = (char: string | undefined): boolean => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/** Whether a character of plain text would read as markdown syntax where it is written. */
const needsEscape = (writer: Writer, text: string, at: number, table: boolean): boolean => {
  const char = text[at];
  const next = text[at + 1];
  switch (char) {
    case '\\':
    case '*':
    case '`':
    case '[':
    case '~':
      return true;
    case '|':
      return table;
    case '_':
      // An underscore inside a word never opens emphasis.
      return !(isWord(text[at - 1] ?? writer.markdown.at(-1)) && isWord(next));
    case '#':
    case '>':
      return writer.atLineStart;
    case '-':
    case '+':
      return writer.atLineStart && (next === undefined || next === ' ');
    case '.':
    case ')':
      return /^\d{1,9}$/.test(writer.line) && (next === undefined || next === ' ');
    default:
      return false;
  }
};

/** The narrowest a table column is written, as the markdown editor writes it. */
const MIN_COLUMN_WIDTH = 3;

/** The marks markdown can write, outermost first; `Code` is innermost since nothing nests inside code. */
const INLINE_MARKS = [Link.name, Strong.name, Emphasis.name, Strikethrough.name, Code.name];

type OpenMark = { name: string; value: unknown; close: string };

const textOf = (node: Node): string => (node.isText ? String(node.tag.param) : '');

const linkTarget = (url: string): string => (/[\s()<>]/.test(url) ? `<${url}>` : url);

const label = (text: string): string => text.replace(/[\\[\]]/g, (char) => `\\${char}`);

/** The delimiters of an inline code span over `content`: longer than any backtick run in it. */
const codeFence = (content: string): { open: string; close: string } => {
  const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = longest > 0 ? ' ' : '';
  return { open: fence + pad, close: pad + fence };
};

/**
 * The document as markdown, with where each text run landed. A view of the document, never its stored form: colour,
 * background, underline, super- and subscript, alignment, text direction and image size are dropped.
 */
export const toMarkdown = (doc: Plot.Doc): MarkdownView => {
  // The Automerge index of the next node, counted as `docToSpans` writes it: one marker per plot or non-text leaf,
  // one per character.
  let index = 0;

  const inline = (nodes: readonly Node[], table = false): MarkdownView => {
    const writer = new Writer();
    const stack: OpenMark[] = [];
    const closeTo = (depth: number) => {
      while (stack.length > depth) {
        writer.raw(stack.pop()?.close ?? '');
      }
    };

    nodes.forEach((node, position) => {
      if (node.isText) {
        const marks = INLINE_MARKS.flatMap((name) => {
          const mark = node.marks.find((candidate) => candidate.name === name);
          return mark ? [{ name, value: mark.value }] : [];
        });
        let common = 0;
        while (
          common < stack.length &&
          common < marks.length &&
          stack[common].name === marks[common].name &&
          stack[common].value === marks[common].value
        ) {
          common++;
        }
        closeTo(common);
        for (const mark of marks.slice(common)) {
          switch (mark.name) {
            case Link.name:
              writer.raw('[');
              stack.push({ ...mark, close: `](${linkTarget(String(mark.value))})` });
              break;
            case Strong.name:
              writer.raw('**');
              stack.push({ ...mark, close: '**' });
              break;
            case Emphasis.name:
              writer.raw('_');
              stack.push({ ...mark, close: '_' });
              break;
            case Strikethrough.name:
              writer.raw('~~');
              stack.push({ ...mark, close: '~~' });
              break;
            case Code.name: {
              let content = '';
              for (
                let next = position;
                next < nodes.length && nodes[next].marks.some((mark) => mark.name === Code.name);
                next++
              ) {
                content += textOf(nodes[next]);
              }
              const { open, close } = codeFence(content);
              writer.raw(open);
              stack.push({ ...mark, close });
              break;
            }
          }
        }

        const text = textOf(node);
        const inCode = stack.some((mark) => mark.name === Code.name);
        for (let at = 0; at < text.length; at++) {
          if (!inCode && needsEscape(writer, text, at, table)) {
            writer.raw('\\');
          }
          writer.char(text[at], index + at);
        }
        index += text.length;
        return;
      }

      const stored = index++;
      switch (node.name) {
        case 'LineBreak':
          writer.raw('\\\n');
          break;
        case 'ObjectLink':
          closeTo(0);
          writer.atom(`[${label(node.mark(ObjectLabel) ?? '')}](${linkTarget(String(node.tag.param))})`, stored);
          break;
        case 'Image':
          closeTo(0);
          writer.atom(`![${label(node.mark(ImageAlt) ?? '')}](${linkTarget(String(node.tag.param))})`, stored);
          break;
      }
    });

    closeTo(0);
    return writer.view();
  };

  const code = (node: Plot): MarkdownView => {
    const writer = new Writer();
    for (const child of node.content) {
      if (child.isText) {
        const text = textOf(child);
        for (let at = 0; at < text.length; at++) {
          writer.char(text[at], index + at);
        }
        index += text.length;
      } else {
        index++;
        writer.raw('\n');
      }
    }
    const body = writer.view();
    if (node.mark(Frontmatter)) {
      return concat([raw('---\n'), body, raw('\n---')]);
    }
    const longest = Math.max(0, ...(body.markdown.match(/`{3,}/g) ?? []).map((run) => run.length));
    const fence = '`'.repeat(Math.max(3, longest + 1));
    return concat([raw(`${fence}${node.mark(CodeBlockLanguage) ?? ''}\n`), body, raw(`\n${fence}`)]);
  };

  const list = (node: Plot, ordered: boolean): MarkdownView => {
    const start = typeof node.tag.param === 'number' ? node.tag.param : 1;
    const items = node.content.map((item, position) => {
      index++;
      const content = item instanceof Plot ? item.content : [];
      // A nested list follows its item's text directly; other blocks are separated by a blank line.
      const rendered = renderBlocks(content);
      const body = join(
        rendered.map(({ view }) => view),
        (at) => (isList(rendered[at].node) ? '\n' : '\n\n'),
      );
      const marker = ordered ? `${start + position}. ` : '- ';
      const task = item.mark(TaskItem);
      const checkbox = task === undefined ? '' : task ? '[x] ' : '[ ] ';
      return indent(body, marker + checkbox, ' '.repeat(marker.length));
    });
    return join(items, '\n');
  };

  /** A GFM table laid out as the markdown editor's `serializeTable` writes one, so its pipes line up. */
  const table = (node: Plot): MarkdownView => {
    const rows = node.content.map((row) => {
      index++;
      return (row instanceof Plot ? row.content : []).map((cell) => {
        index++;
        return inline(cell instanceof Plot ? cell.content : [], true);
      });
    });
    const [header = [], ...body] = rows;
    const align = (header.length > 0 && node.content[0] instanceof Plot ? node.content[0].content : []).map((cell) =>
      cell.mark(Alignment),
    );
    const widths = header.map((_, col) =>
      Math.max(MIN_COLUMN_WIDTH, ...rows.map((row) => row[col]?.markdown.length ?? 0)),
    );
    const pad = (cell: MarkdownView, col: number): MarkdownView => {
      const spare = Math.max(0, widths[col] - cell.markdown.length);
      const before = align[col] === 'end' ? spare : align[col] === 'center' ? Math.floor(spare / 2) : 0;
      return concat([raw(' '.repeat(before)), cell, raw(' '.repeat(spare - before))]);
    };
    const delimiter = widths.map((width, col) =>
      raw(
        align[col] === 'center'
          ? `:${'-'.repeat(width - 2)}:`
          : align[col] === 'end'
            ? `${'-'.repeat(width - 1)}:`
            : '-'.repeat(width),
      ),
    );
    const line = (cells: readonly MarkdownView[]) => concat([raw('| '), join(cells, ' | '), raw(' |')]);
    const padded = (row: readonly MarkdownView[]) => widths.map((_, col) => pad(row[col] ?? raw(''), col));
    return join([line(padded(header)), line(delimiter), ...body.map((row) => line(padded(row)))], '\n');
  };

  const block = (node: Node): MarkdownView => {
    const stored = index++;
    if (!(node instanceof Plot)) {
      switch (node.name) {
        case 'HorizontalRule':
          return raw('---');
        case 'ObjectEmbed':
        case 'Figure': {
          const writer = new Writer();
          const text = node.name === 'ObjectEmbed' ? node.mark(ObjectLabel) : node.mark(ImageAlt);
          writer.atom(`![${label(text ?? '')}](${linkTarget(String(node.tag.param))})`, stored);
          return writer.view();
        }
        default:
          return raw('');
      }
    }

    switch (node.name) {
      case 'Paragraph':
        return inline(node.content);
      case 'Heading':
        return concat([raw(`${'#'.repeat(Number(node.tag.param))} `), inline(node.content)]);
      case 'CodeBlock':
        return code(node);
      case 'Blockquote':
        return indent(join(blocks(node.content), '\n\n'), '> ', '> ');
      case 'BulletList':
        return list(node, false);
      case 'OrderedList':
        return list(node, true);
      case 'Table':
        return table(node);
      default:
        // A plot markdown has no form for keeps its content: inline content as a paragraph, blocks as they are.
        return node.content.every((child) => child.isInline)
          ? inline(node.content)
          : join(blocks(node.content), '\n\n');
    }
  };

  const isList = (node: Node | undefined): boolean => node?.name === 'BulletList' || node?.name === 'OrderedList';

  /** The blocks rendered in order; an empty one (an empty paragraph) writes nothing but still counts its marker. */
  const renderBlocks = (nodes: readonly Node[]): { node: Node; view: MarkdownView }[] =>
    nodes.map((node) => ({ node, view: block(node) })).filter(({ view }) => view.markdown.length > 0);

  const blocks = (nodes: readonly Node[]): MarkdownView[] => renderBlocks(nodes).map(({ view }) => view);

  const body = join(blocks(doc.content), '\n\n');
  return body.markdown.length > 0 ? concat([body, raw('\n')]) : body;
};
