//
// Copyright 2026 DXOS.org
//

/** Blocks that hold other blocks get their own lines and indent their children. */
const containerTags = new Set(['ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'figure']);

/** Blocks that hold inline content are kept on one line. */
const leafTags = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'pre',
  'td',
  'th',
  'figcaption',
  'hr',
  'img',
]);

/** Indents serialized HTML so its structure is readable beside the editor. */
export const formatHtml = (html: string): string => {
  const lines: string[] = [];
  let depth = 0;
  let line = '';
  const flush = () => {
    if (line.length > 0) {
      lines.push('  '.repeat(depth) + line);
      line = '';
    }
  };

  for (const token of html.split(/(<\/?[a-zA-Z][a-zA-Z0-9]*[^>]*>)/).filter(Boolean)) {
    const match = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)/.exec(token);
    const tag = match?.[2].toLowerCase();
    const closing = match?.[1] === '/';
    if (tag && containerTags.has(tag)) {
      flush();
      if (closing) {
        depth = Math.max(0, depth - 1);
      }
      lines.push('  '.repeat(depth) + token);
      if (!closing) {
        depth++;
      }
    } else if (tag && leafTags.has(tag)) {
      if (!closing) {
        flush();
      }
      line += token;
      if (closing || tag === 'hr' || tag === 'img') {
        flush();
      }
    } else {
      line += token;
    }
  }
  flush();

  return lines.join('\n');
};
