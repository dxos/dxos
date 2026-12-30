//
// Copyright 2026 DXOS.org
//

/** What a harness extension told the model: `notesNotInView` of `@dxos/assistant` writes it. */
const NOTE = /^<note from="([^"]+)">\n([\s\S]*)\n<\/note>$/;

/**
 * System-written text as the reader sees it: a note of a harness extension loses its tag, which is for the model, and
 * starts with the extension's name as its title; any other text stays as it is.
 */
export const readableNote = (text: string): string => {
  const [, name, body] = NOTE.exec(text.trim()) ?? [];
  if (name === undefined) {
    return text;
  }
  const title = name.replace(/-/g, ' ');
  return `${title.charAt(0).toUpperCase()}${title.slice(1)}\n${body}`;
};
