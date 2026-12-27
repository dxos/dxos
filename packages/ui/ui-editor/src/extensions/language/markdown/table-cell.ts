//
// Copyright 2026 DXOS.org
//

import { markdownLanguage } from '@codemirror/lang-markdown';
import { type SyntaxNode } from '@lezer/common';
import { decodeString } from 'micromark-util-decode-string';

/** A run of a cell's text and how its markdown formats it. */
export type TableCellRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  /** Where a link's text leads. */
  url?: string;
  /**
   * The destination as the cell's markdown writes it, of a bracketed link; a bare address has none. The `\|` by which a
   * row holds a pipe is the table's escape and not the cell's, so it is already undone.
   */
  source?: string;
};

/** What no formatted text is without, so most cells are never parsed. */
const MARKUP = /[*_`~[\\]|:\/\//;

/** Keeps a cell that starts as a heading, a list or a quote does a line of text, which is all a cell can hold. */
const LEAD = 'x ';

const FORMATS: Record<string, Omit<TableCellRun, 'text'>> = {
  StrongEmphasis: { bold: true },
  Emphasis: { italic: true },
  Strikethrough: { strike: true },
  InlineCode: { code: true },
};

const MARKS = ['EmphasisMark', 'CodeMark', 'StrikethroughMark'];

/** Where a link leads, of its destination as markdown writes it: in angle brackets, with escapes and entities. */
const parseDestination = (text: string): string => decodeString(text.replace(/^<(.*)>$/, '$1'));

/** The text of a table's cell as its inline markdown formats it, without the marks that say so. */
export const parseTableCell = (text: string): TableCellRun[] => {
  if (!MARKUP.test(text)) {
    return text.length > 0 ? [{ text }] : [];
  }

  const source = LEAD + text;
  const runs: TableCellRun[] = [];
  const add = (from: number, to: number, format: Omit<TableCellRun, 'text'>) => {
    const start = Math.max(from, LEAD.length);
    if (start < to) {
      runs.push({ ...format, text: source.slice(start, to) });
    }
  };

  /** Adds the text of `parent` from `from` to `to`, the parts its children format each by their own. */
  const visit = (parent: SyntaxNode, from: number, to: number, format: Omit<TableCellRun, 'text'>) => {
    let position = from;
    for (let node = parent.firstChild; node && node.from < to; node = node.nextSibling) {
      // The mark that opens a link comes before its text.
      if (node.to <= from) {
        continue;
      }
      add(position, node.from, format);
      position = node.to;
      if (MARKS.includes(node.name)) {
        continue;
      }
      if (node.name === 'Escape') {
        add(node.from + 1, node.to, format);
      } else if (node.name === 'URL') {
        add(node.from, node.to, { ...format, url: format.url ?? source.slice(node.from, node.to) });
      } else if (node.name === 'Link') {
        const url = node.getChild('URL');
        const [open, close] = node.getChildren('LinkMark');
        if (url && open && close) {
          const destination = source.slice(url.from, url.to);
          visit(node, open.to, close.from, { ...format, url: parseDestination(destination), source: destination });
        } else {
          add(node.from, node.to, format);
        }
      } else if (node.name in FORMATS) {
        visit(node, node.from, node.to, { ...format, ...FORMATS[node.name] });
      } else {
        add(node.from, node.to, format);
      }
    }
    add(position, to, format);
  };

  const paragraph = markdownLanguage.parser.parse(source).topNode.firstChild;
  if (!paragraph) {
    return [{ text }];
  }
  visit(paragraph, 0, source.length, {});
  return runs;
};
