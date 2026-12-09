//
// Copyright 2026 DXOS.org
//

/** The identifier at a point in a line of code, and the dotted path it ends (`Effect.gen` for `gen`). */
export type IdentifierAt = {
  /** Offsets of the identifier itself, which is what is underlined. */
  readonly start: number;
  readonly end: number;
  /** The path from the head of the member chain down to the identifier, which is what is resolved. */
  readonly path: readonly string[];
};

const isIdentifierChar = (char: string | undefined): boolean => char !== undefined && /[\w$]/.test(char);

/** Words that name no declaration, so ⌘ over one shows no link. */
const KEYWORDS = new Set(
  (
    'abstract as async await break case catch class const continue debugger declare default delete do else enum ' +
    'export extends false finally for from function get if implements import in infer instanceof interface is ' +
    'keyof let new null of package private protected public readonly return satisfies set static super switch ' +
    'this throw true try type typeof undefined unique var void while with yield any boolean never number object ' +
    'string symbol unknown bigint'
  ).split(' '),
);

/**
 * The identifier under `offset` in `text`, and the member chain before it: `a.b?.c` with the pointer on
 * `c` is the path `a.b.c`. A chain is cut after a keyword (`this.x` is `x`), and a number or keyword is
 * no identifier at all.
 */
export const identifierAt = (text: string, offset: number): IdentifierAt | undefined => {
  // The pointer over the right half of a character puts the caret after it.
  const at = isIdentifierChar(text[offset]) ? offset : isIdentifierChar(text[offset - 1]) ? offset - 1 : undefined;
  if (at === undefined) {
    return undefined;
  }
  let start = at;
  while (isIdentifierChar(text[start - 1])) {
    start--;
  }
  let end = at + 1;
  while (isIdentifierChar(text[end])) {
    end++;
  }
  const word = text.slice(start, end);
  if (/^\d/.test(word) || KEYWORDS.has(word)) {
    return undefined;
  }
  const path = [word];
  let cursor = start;
  for (;;) {
    let dot = cursor - 1;
    if (text[dot] !== '.') {
      break;
    }
    if (text[dot - 1] === '?') {
      dot--;
    }
    let head = dot;
    while (isIdentifierChar(text[head - 1])) {
      head--;
    }
    const segment = text.slice(head, dot);
    if (segment.length === 0 || /^\d/.test(segment) || KEYWORDS.has(segment)) {
      break;
    }
    path.unshift(segment);
    cursor = head;
  }
  return { start, end, path };
};
