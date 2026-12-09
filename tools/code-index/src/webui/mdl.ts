//
// Copyright 2026 DXOS.org
//

import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { type Highlighter } from '@lezer/highlight';

import { MDL_TOKEN_STYLES, type MdlToken, mdlTokens } from '@dxos/deus/extension';
import { highlightLines } from '@dxos/ui-editor';

/** The language `languageOf` gives an `.mdl` spec. */
export const MDL = 'mdl';
/** One block cut out of a spec: all of it is Deus, with no fence around it to say so. */
export const MDL_BLOCK = 'mdl-block';

const support = markdown({ codeLanguages: languages });

/** One line rebuilt from its MDL tokens: plain text between them, each token coloured as the spec editor colours it. */
const tokenLine = (line: string, lineFrom: number, tokens: readonly MdlToken[]): DocumentFragment => {
  const fragment = document.createDocumentFragment();
  let pos = 0;
  for (const token of tokens) {
    const from = token.from - lineFrom;
    const to = Math.min(token.to - lineFrom, line.length);
    if (from > pos) {
      fragment.appendChild(document.createTextNode(line.slice(pos, from)));
    }
    const span = document.createElement('span');
    span.className = token.className;
    span.style.color = MDL_TOKEN_STYLES[token.className]?.color ?? '';
    span.style.fontStyle = MDL_TOKEN_STYLES[token.className]?.fontStyle ?? '';
    span.textContent = line.slice(from, to);
    fragment.appendChild(span);
    pos = to;
  }
  if (pos < line.length) {
    fragment.appendChild(document.createTextNode(line.slice(pos)));
  }
  return fragment;
};

const plainLine = (line: string): DocumentFragment => {
  const fragment = document.createDocumentFragment();
  fragment.appendChild(document.createTextNode(line));
  return fragment;
};

/**
 * A spec coloured as the spec editor colours it, one fragment per line: its prose by the Markdown
 * highlighter, and its frontmatter and ```mdl fences by Deus's own tokens, which the editor lays over
 * the Markdown in the same way.
 */
export const highlightMdl = async (code: string, highlighter: Highlighter): Promise<DocumentFragment[] | undefined> => {
  const prose = await highlightLines(code, support, undefined, highlighter);
  const tokens = mdlTokens(code, support.language.parser.parse(code));
  const byLine = new Map<number, MdlToken[]>();
  const lines = code.split('\n');
  const starts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    starts.push(offset);
    offset += line.length + 1;
  }
  let index = 0;
  for (const token of tokens) {
    while (index + 1 < starts.length && starts[index + 1] <= token.from) {
      index++;
    }
    byLine.set(index, [...(byLine.get(index) ?? []), token]);
  }
  return lines.map((line, number) => {
    const own = byLine.get(number);
    return own ? tokenLine(line, starts[number], own) : (prose?.[number] ?? plainLine(line));
  });
};

/** `code` highlighted for a card, one fragment per line: a spec as the spec editor shows it, else by the editor's language. */
export const highlightCard = (
  code: string,
  language: string,
  highlighter: Highlighter,
): Promise<DocumentFragment[] | undefined> =>
  language === MDL
    ? highlightMdl(code, highlighter)
    : language === MDL_BLOCK
      ? highlightMdl(`\`\`\`mdl\n${code}\n\`\`\``, highlighter).then((lines) => lines?.slice(1, -1))
      : highlightLines(code, language, undefined, highlighter);
