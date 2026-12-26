//
// Copyright 2026 DXOS.org
//

import { syntaxTree } from '@codemirror/language';
import { type Extension, Prec, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

import { type HeadingLevel, markdownTheme } from '../../../styles/index.ts';

const HEADING = /^(?:ATX|Setext)Heading([1-6])$/;

const levels: HeadingLevel[] = [1, 2, 3, 4, 5, 6];

const marks = new Map(
  levels.map((level) => [
    String(level),
    Decoration.mark({
      attributes: { style: `font-size: ${markdownTheme.heading(level).fontSize}` },
      // Opens ahead of the widget that replaces the heading's `#`s with its number, so the number is sized too.
      inclusiveStart: true,
    }),
  ]),
);

const buildDecorations = ({ state, visibleRanges }: EditorView): DecorationSet => {
  const builder = new RangeSetBuilder<Decoration>();
  let last = -1;
  for (const { from, to } of visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        const mark = marks.get(HEADING.exec(node.name)?.[1] ?? '');
        // Two visible ranges can meet inside one heading.
        if (mark && node.from > last && node.from < node.to) {
          last = node.from;
          builder.add(node.from, node.to, mark);
        }
      },
    });
  }
  return builder.finish();
};

/**
 * Gives headings their text size on an element around all other marks. The highlighter sizes only the innermost ones, so
 * a mark's background or outline (a search match, a comment) would otherwise be as tall as body text.
 */
export const headingSize = (): Extension =>
  Prec.lowest(
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;

        constructor(view: EditorView) {
          this.decorations = buildDecorations(view);
        }

        update({ view, state, startState, docChanged, viewportChanged }: ViewUpdate) {
          if (docChanged || viewportChanged || syntaxTree(state) !== syntaxTree(startState)) {
            this.decorations = buildDecorations(view);
          }
        }
      },
      { decorations: (plugin) => plugin.decorations },
    ),
  );
