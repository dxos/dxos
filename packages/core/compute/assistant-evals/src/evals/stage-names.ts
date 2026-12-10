//
// Copyright 2026 DXOS.org
//

/**
 * The source with its comments removed and its string literals kept whole, so words in a comment never read as code
 * and a `//` inside a string (a URL) never reads as a comment.
 */
export const stripComments = (source: string): string => {
  let out = '';
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') {
        index++;
      }
    } else if (char === '/' && next === '*') {
      const end = source.indexOf('*/', index + 2);
      index = end === -1 ? source.length : end + 2;
      out += ' ';
    } else if (char === "'" || char === '"' || char === '`') {
      const start = index++;
      while (index < source.length && source[index] !== char) {
        index += source[index] === '\\' ? 2 : 1;
      }
      index++;
      out += source.slice(start, index);
    } else {
      out += char;
      index++;
    }
  }
  return out;
};

/** The `Stage.*(name, …)` names a pipeline script declares in code. */
export const stageNames = (source: string): string[] =>
  [...stripComments(source).matchAll(/Stage\.\w+\(\s*['"`]([^'"`]+)['"`]/g)].map(([, name]) => name);
