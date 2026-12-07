//
// Copyright 2026 DXOS.org
//

import { syntaxTree } from '@codemirror/language';
import { type Extension, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { type Tree } from '@lezer/common';

import { BLOCK_TYPES } from './constants.ts';

// Per-type hue palette for block type keyword.
const BLOCK_TYPE_COLORS: Record<(typeof BLOCK_TYPES)[number], string> = {
  ext: 'var(--color-violet-400)',
  type: 'var(--color-blue-400)',
  op: 'var(--color-orange-400)',
  feat: 'var(--color-emerald-400)',
  feature: 'var(--color-sky-400)',
  scenario: 'var(--color-cyan-400)',
  test: 'var(--color-teal-400)',
  component: 'var(--color-pink-400)',
  service: 'var(--color-yellow-400)',
  db: 'var(--color-red-400)',
  module: 'var(--color-indigo-400)',
  suite: 'var(--color-lime-400)',
  decision: 'var(--color-amber-400)',
  question: 'var(--color-orange-300)',
  verdict: 'var(--color-green-400)',
  plugin: 'var(--color-fuchsia-400)',
  uses: 'var(--color-rose-400)',
  table: 'var(--color-red-400)',
  binding: 'var(--color-slate-300)',
  actor: 'var(--color-yellow-300)',
  route: 'var(--color-orange-300)',
  keyspace: 'var(--color-red-300)',
};

/** The colour of each MDL token class, as the spec editor shows it; shared so any renderer matches it. */
export const MDL_TOKEN_STYLES: Record<string, { readonly color: string; readonly fontStyle?: string }> = {
  'cm-mdl-fence-tick': { color: 'var(--color-slate-400)' },
  'cm-mdl-block-id': { color: 'var(--color-orange-400)' },
  'cm-mdl-block-header': { color: 'var(--color-pink-400)' },
  'cm-mdl-field': { color: 'var(--color-blue-400)' },
  'cm-mdl-punct': { color: 'var(--color-slate-400)' },
  'cm-mdl-comment': { color: 'var(--color-green-400)', fontStyle: 'italic' },
  ...Object.fromEntries(Object.entries(BLOCK_TYPE_COLORS).map(([type, color]) => [`cm-mdl-block-${type}`, { color }])),
};

const theme = EditorView.baseTheme(
  Object.fromEntries(Object.entries(MDL_TOKEN_STYLES).map(([className, style]) => [`& .${className}`, style])),
);

/** A coloured stretch of an MDL document: offsets into the text, and its `MDL_TOKEN_STYLES` class. */
export type MdlToken = { readonly from: number; readonly to: number; readonly className: string };

/** Colour a single line of the block body using regex matching; offsets are absolute, from `lineFrom`. */
const lineTokens = (tokens: MdlToken[], lineText: string, lineFrom: number): void => {
  const trimmed = lineText.trimStart();
  const indent = lineText.length - trimmed.length;
  const abs = (offset: number) => lineFrom + offset;
  const add = (from: number, to: number, className: string) => tokens.push({ from, to, className });

  // Standalone comment line.
  if (trimmed.startsWith('#')) {
    add(abs(indent), abs(lineText.length), 'cm-mdl-comment');
    return;
  }

  // Field name line: "<fieldName> [id][?]: value"
  // e.g. "req F-1.1: prose", "kind: PieceKind", "piece?: Piece"
  const lineMatch = trimmed.match(/^([\w][\w-]*)(?:\s+([\w][\w.-]*))?(\??)(\s*:)(.*)/s);
  if (!lineMatch) {
    // No field pattern — still color any trailing " #" comment.
    const commentIdx = lineText.indexOf(' #', indent);
    if (commentIdx >= 0) {
      add(abs(commentIdx + 1), abs(lineText.length), 'cm-mdl-comment');
    }
    return;
  }

  const [, fieldName, id, optMarker, colonPart] = lineMatch;

  // Field name.
  const fieldFrom = abs(indent);
  add(fieldFrom, fieldFrom + fieldName.length, 'cm-mdl-field');

  let pos = indent + fieldName.length;

  // Optional id between field name and colon (e.g. F-1.1).
  if (id) {
    const idFrom = abs(pos + 1); // +1 for the space
    add(idFrom, idFrom + id.length, 'cm-mdl-block-id');
    pos += 1 + id.length;
  }

  // Optional ? marker.
  if (optMarker) {
    add(abs(pos), abs(pos + 1), 'cm-mdl-punct');
    pos += 1;
  }

  // Colon — last char of colonPart (colonPart matches \s*:).
  const colonPos = pos + colonPart.length - 1;
  add(abs(colonPos), abs(colonPos + 1), 'cm-mdl-punct');
  pos += colonPart.length;

  // Inline comment: first " #" after the colon.
  const commentOffset = lineText.indexOf(' #', pos);
  const valueEnd = commentOffset >= 0 ? commentOffset : lineText.length;

  // Value expression highlighting (must come before comment to maintain ascending order).
  const valueStart = pos;
  const valuePart = lineText.slice(valueStart, valueEnd);

  // Bracketed identifier list (e.g. "[InvalidMove, WrongTurn, GameOver]"), scanned left to right.
  const bracketMatch = valuePart.match(/^\s*\[([^\]]*)\]/);
  if (bracketMatch) {
    const openIdx = valueStart + valuePart.indexOf('[');
    const closeIdx = valueStart + valuePart.indexOf(']');
    add(abs(openIdx), abs(openIdx + 1), 'cm-mdl-punct');

    const inner = bracketMatch[1];
    const tokenRe = /(\w[\w-]*)|,/g;
    let token: RegExpExecArray | null;
    while ((token = tokenRe.exec(inner)) !== null) {
      const tokenFrom = openIdx + 1 + token.index;
      add(
        abs(tokenFrom),
        abs(tokenFrom + (token[1] ? token[0].length : 1)),
        token[1] ? 'cm-mdl-block-id' : 'cm-mdl-punct',
      );
    }

    add(abs(closeIdx), abs(closeIdx + 1), 'cm-mdl-punct');
  }

  // Pipe separators in union types (e.g. "a | b | c").
  let pipeIdx = valuePart.indexOf('|');
  while (pipeIdx >= 0) {
    const absIdx = valueStart + pipeIdx;
    add(abs(absIdx), abs(absIdx + 1), 'cm-mdl-punct');
    pipeIdx = valuePart.indexOf('|', pipeIdx + 1);
  }

  // Inline comment added last to keep the tokens in ascending order.
  if (commentOffset >= 0) {
    add(abs(commentOffset + 1), abs(lineText.length), 'cm-mdl-comment');
  }
};

/**
 * The coloured tokens of an MDL document, in ascending order: its frontmatter, and the ticks, header
 * and body of each ```mdl fence, found in `tree`, the document's Markdown parse. Outside those, the
 * Markdown highlighter colours the text.
 */
export const mdlTokens = (text: string, tree: Tree): MdlToken[] => {
  const tokens: MdlToken[] = [];

  // Frontmatter: detect YAML block at document start, delimited by ---.
  const fmMatch = text.match(/^---\n([\s\S]*?\n)---(?:\n|$)/);
  if (fmMatch) {
    tokens.push({ from: 0, to: 3, className: 'cm-mdl-fence-tick' });
    let lineOffset = 4; // skip '---\n'
    for (const line of fmMatch[1].split('\n')) {
      if (line.trim()) {
        lineTokens(tokens, line, lineOffset);
      }
      lineOffset += line.length + 1;
    }
    const closeFrom = 4 + fmMatch[1].length;
    tokens.push({ from: closeFrom, to: closeFrom + 3, className: 'cm-mdl-fence-tick' });
  }

  tree.iterate({
    enter(node) {
      if (node.name !== 'CodeInfo') {
        return;
      }

      // Only handle ```mdl fences.
      if (text.slice(node.from, node.to).trim() !== 'mdl') {
        return;
      }

      // Color ``` ticks + "mdl" keyword in muted grey.
      const tickFrom = node.from - 3;
      if (tickFrom >= 0) {
        tokens.push({ from: tickFrom, to: node.to, className: 'cm-mdl-fence-tick' });
      }

      // Find the CodeText sibling that holds the block body.
      let child = node.node.parent?.firstChild ?? null;
      while (child && child.name !== 'CodeText') {
        child = child.nextSibling ?? null;
      }
      if (!child) {
        return;
      }

      const bodyFrom = child.from;
      const lines = text.slice(bodyFrom, child.to).split('\n');
      let lineOffset = 0;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineFrom = bodyFrom + lineOffset;

        if (i === 0) {
          // First body line: "<blockType> [id][: label]"
          // e.g. "type Color", "feat F-1: Start Game", "test T-1: description"
          const headerMatch = line.match(/^(\s*)(\w+)(?:\s+([\w][\w.-]*))?(\s*:\s*)?(.*)?$/);
          if (headerMatch) {
            const [, leadingSpace, blockType, id, colon, label] = headerMatch;
            if (Object.hasOwn(BLOCK_TYPE_COLORS, blockType)) {
              // Block type keyword.
              const typeFrom = lineFrom + leadingSpace.length;
              const typeTo = typeFrom + blockType.length;
              tokens.push({ from: typeFrom, to: typeTo, className: `cm-mdl-block-${blockType}` });

              // Identifier (e.g. F-1, T-1, Color) — white/bright so it stands out.
              if (id) {
                const idFrom = typeTo + 1; // +1 for the space
                const idTo = idFrom + id.length;
                tokens.push({ from: idFrom, to: idTo, className: 'cm-mdl-block-id' });

                // Label after colon — muted.
                if (colon && label) {
                  tokens.push({
                    from: idTo + colon.length,
                    to: lineFrom + line.length,
                    className: 'cm-mdl-block-header',
                  });
                }
              }
            }
          }
        } else {
          lineTokens(tokens, line, lineFrom);
        }

        lineOffset += line.length + 1; // +1 for '\n'
      }
    },
  });

  return tokens;
};

const buildDecorations = (view: EditorView): DecorationSet => {
  const builder = new RangeSetBuilder<Decoration>();
  const { state } = view;
  for (const token of mdlTokens(state.doc.toString(), syntaxTree(state))) {
    builder.add(token.from, token.to, Decoration.mark({ class: token.className }));
  }
  return builder.finish();
};

/**
 * Decorates Spec mdl fenced blocks:
 *   - Mutes the ``` ticks and `mdl` keyword (slate-500)
 *   - Colors the block type keyword on the first body line (per-type hue)
 *   - Colors field names in block body lines (blue-400)
 *   - Colors comments in block body lines (green-400, italic)
 */
export const mdlFenceHighlight: Extension = [
  theme,
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    {
      decorations: (instance) => instance.decorations,
    },
  ),
];
