//
// Copyright 2026 DXOS.org
//

import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';

import { escapeRegExpSource } from '../../util/index.ts';
import { AnchorWidget } from './anchor.ts';

/** An object that plain text names, and the names it goes by there. */
export type NamedObject = { readonly uri: string; readonly names: readonly string[] };

/** Text that is not prose: a name in it is part of code or of a link that leads elsewhere. */
const SKIPPED = new Set(['InlineCode', 'FencedCode', 'CodeBlock', 'Link', 'Image', 'URL', 'Autolink', 'HTMLTag']);

const isSkipped = (state: EditorState, pos: number): boolean => {
  for (let node = syntaxTree(state).resolveInner(pos, 1); node.parent; node = node.parent) {
    if (SKIPPED.has(node.name)) {
      return true;
    }
  }
  return false;
};

/**
 * Shows each name of an object in read-only text as a link chip that carries the object's preview card. The document
 * is not changed. A name matches as it is spelled, since many are also words. An `@name` is a mention and stays one.
 */
export const objectNames = (objects: readonly NamedObject[]): Extension => {
  const uris = new Map(objects.flatMap(({ uri, names }) => names.map((name) => [name, uri] as const)));
  uris.delete('');
  if (uris.size === 0) {
    return [];
  }

  // The longest name first, so that a full name is one link rather than its first name.
  const names = [...uris.keys()].sort((left, right) => right.length - left.length).map(escapeRegExpSource);
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_@])(?:${names.join('|')})(?![\\p{L}\\p{M}\\p{N}_])`, 'gu');
  return EditorView.decorations.compute(['doc'], (state) => {
    const links: Range<Decoration>[] = [];
    for (const match of state.doc.toString().matchAll(pattern)) {
      const uri = uris.get(match[0]);
      if (uri && !isSkipped(state, match.index)) {
        links.push(
          Decoration.replace({ widget: new AnchorWidget(match[0], uri) }).range(
            match.index,
            match.index + match[0].length,
          ),
        );
      }
    }
    return Decoration.set(links);
  });
};
