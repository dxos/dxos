//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Support from './Support.ts';

/** The section the update stage writes to; research does not read it, so a question is never its own evidence. */
export const OPEN_QUESTIONS = 'Open questions';

export type PassagesOptions = {
  /** Headings whose sections are not passages. */
  readonly exclude?: readonly string[];
};

/** The headed sections of a markdown document; text before the first `##` heading belongs to no passage. */
export const passagesOf = (
  { document, title, content }: { document: string; title: string; content: string },
  { exclude = [OPEN_QUESTIONS] }: PassagesOptions = {},
): Support.Passage[] =>
  content
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [heading = '', ...body] = section.split('\n');
      return { document, title, heading: heading.trim(), text: body.join(' ').replace(/\s+/g, ' ').trim() };
    })
    .filter((passage) => passage.text.length > 0 && !exclude.includes(passage.heading));

/**
 * A markdown document with `lines` added to its `heading` section, which is appended when the document has none.
 * Undefined when the document already holds every line, so a re-run writes nothing.
 */
export const withNotes = (content: string, lines: readonly string[], heading = OPEN_QUESTIONS): string | undefined => {
  const held = new Set(content.split('\n').map((line) => line.trim()));
  const fresh = [...new Set(lines)].filter((line) => !held.has(line.trim()));
  if (fresh.length === 0) {
    return undefined;
  }
  const sections = content.split(/^(?=## )/m);
  const index = sections.findIndex((section) => section.split('\n')[0].trim() === `## ${heading}`);
  if (index === -1) {
    return `${content.trimEnd()}\n\n## ${heading}\n\n${fresh.join('\n')}\n`;
  }
  sections[index] = `${sections[index].trimEnd()}\n${fresh.join('\n')}\n${index < sections.length - 1 ? '\n' : ''}`;
  return sections.join('');
};
