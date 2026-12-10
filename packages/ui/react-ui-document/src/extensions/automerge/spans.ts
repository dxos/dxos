//
// Copyright 2026 DXOS.org
//

import { type MarkSet, type MaterializeValue, type Span } from '@automerge/automerge';
import { Leaf, Mark, type Node, Plot, type Schema } from 'wordgard/doc';

/**
 * The value of an Automerge block marker. Every Wordgard node other than text gets one, in document
 * order: `parents` names the enclosing plots, so the tree can be rebuilt from the flat sequence.
 * Text that follows a marker belongs to the innermost open plot.
 */
export type BlockValue = {
  type: string;
  parents: string[];
  /** Leaves (line breaks, images, rules) hold no content, so they do not open a plot. */
  leaf?: boolean;
  param?: Scalar;
  marks?: MarkSet;
};

/** The values a mark or a node parameter may have in the shared document. */
type Scalar = string | number | boolean;

/** Marks that do not extend over text typed at their end (e.g., links), keyed by name. */
export const getMarkExpansion = (schema: Schema): Record<string, 'after' | 'none'> =>
  Object.fromEntries(schema.marks.map((type) => [type.name, type.inclusive ? 'after' : 'none']));

const isScalar = (value: unknown): value is Scalar =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';

/** Parameterless marks (`Mark<null>`) are stored as `true`; marks with non-scalar values are not supported. */
const encodeMarks = (marks: Mark.Set): MarkSet | undefined => {
  const entries = marks.flatMap((mark): [string, Scalar][] =>
    mark.value === null ? [[mark.name, true]] : isScalar(mark.value) ? [[mark.name, mark.value]] : [],
  );
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

const decodeMarks = (schema: Schema, marks: unknown): Mark.Set => {
  if (!marks || typeof marks !== 'object') {
    return Mark.none;
  }

  return Object.entries(marks).reduce<Mark.Set>((set, [name, value]) => {
    const type = schema.getMark(name);
    const mark = !type ? null : type.default && value === true ? type.default : isScalar(value) ? type.of(value) : null;
    return mark ? mark.addToSet(set) : set;
  }, Mark.none);
};

const blockValue = (node: Node, parents: string[], leaf: boolean): BlockValue => {
  const param = node.tag.param;
  const marks = encodeMarks(node.marks);
  return {
    type: node.name,
    parents,
    ...(leaf ? { leaf: true } : {}),
    ...(isScalar(param) ? { param } : {}),
    ...(marks ? { marks } : {}),
  };
};

/** Flattens a document into Automerge rich-text spans (block markers and marked text). */
export const docToSpans = (doc: Plot.Doc): Span[] => {
  const spans: Span[] = [];
  const visit = (node: Node, parents: string[]) => {
    if (node.isText) {
      const value = node.tag.param;
      if (typeof value === 'string' && value.length > 0) {
        const marks = encodeMarks(node.marks);
        spans.push({ type: 'text', value, ...(marks ? { marks } : {}) });
      }
    } else if (node instanceof Plot) {
      spans.push({ type: 'block', value: blockValue(node, parents, false) });
      const path = [...parents, node.name];
      node.content.forEach((child) => visit(child, path));
    } else {
      spans.push({ type: 'block', value: blockValue(node, parents, true) });
    }
  };

  doc.content.forEach((child) => visit(child, []));
  return spans;
};

type Frame = { tag: Plot.Tag; content: Node[] };

const readBlock = (value: { [key: string]: MaterializeValue }) => ({
  type: typeof value.type === 'string' ? value.type : '',
  parents: Array.isArray(value.parents)
    ? value.parents.filter((parent): parent is string => typeof parent === 'string')
    : [],
  leaf: value.leaf === true,
  param: isScalar(value.param) ? value.param : undefined,
  marks: value.marks,
});

/**
 * Rebuilds a document from Automerge rich-text spans.
 * Spans written concurrently by several peers may not nest as the schema requires: missing parents are
 * created, unknown types become paragraphs, and plain text with newlines (e.g., markdown written by a
 * text editor) is split into paragraphs. Content the schema rejects in place is dropped.
 */
export const spansToDoc = (schema: Schema, spans: readonly Span[]): Plot.Doc => {
  const fallback = schema.getNode('Paragraph');
  const lineBreak = schema.getNode('LineBreak');
  const root: Node[] = [];
  const stack: Frame[] = [];
  const top = () => stack.at(-1)?.content ?? root;

  const close = (depth: number) => {
    while (stack.length > depth) {
      const frame = stack.pop();
      if (frame) {
        top().push(frame.tag.create(frame.content));
      }
    }
  };

  const plotTag = (name: string, param: Scalar | undefined, marks: Mark.Set): Plot.Tag | undefined => {
    const type = schema.getNode(name) ?? fallback;
    if (!type?.isPlot) {
      return undefined;
    }
    const tag = param !== undefined ? type.of(param) : type.default;
    return marks.length > 0 ? tag?.withMarks(marks) : (tag ?? undefined);
  };

  // Keep the open plots that match the marker's parents; open any that are missing.
  const align = (parents: string[]) => {
    let depth = 0;
    while (depth < stack.length && depth < parents.length && stack[depth].tag.name === parents[depth]) {
      depth++;
    }
    close(depth);
    for (const name of parents.slice(depth)) {
      const tag = plotTag(name, undefined, Mark.none);
      if (tag) {
        stack.push({ tag, content: [] });
      }
    }
  };

  const appendText = (text: string, marks: Mark.Set) => {
    // A document whose root holds inline content (the inline schema) takes text without a textblock around it.
    if (stack.length === 0 && fallback?.isPlot) {
      const tag = fallback.default;
      if (tag) {
        stack.push({ tag, content: [] });
      }
    }
    if (text.length > 0) {
      top().push(Leaf.text(text, marks));
    }
  };

  for (const span of spans) {
    if (span.type === 'text') {
      const marks = decodeMarks(schema, span.marks);
      span.value.split('\n').forEach((line, index) => {
        const frame = stack.at(-1);
        if (index > 0 && frame?.tag.name === 'CodeBlock' && lineBreak && !lineBreak.isPlot && lineBreak.default) {
          // Code keeps its lines in one block, as Wordgard writes them.
          frame.content.push(lineBreak.default.withMarks(marks));
        } else if (index > 0) {
          // A newline ends the current textblock; the next line starts a sibling of the same kind.
          stack.pop();
          if (frame) {
            top().push(frame.tag.create(frame.content));
            stack.push({ tag: frame.tag, content: [] });
          }
        }
        appendText(line, marks);
      });
      continue;
    }

    const block = readBlock(span.value);
    align(block.parents);
    const marks = decodeMarks(schema, block.marks);
    if (block.leaf) {
      const type = schema.getNode(block.type);
      if (type && !type.isPlot) {
        const leaf = block.param !== undefined ? type.of(block.param, marks) : type.default?.withMarks(marks);
        if (leaf) {
          top().push(leaf);
        }
      }
    } else {
      const tag = plotTag(block.type, block.param, marks);
      if (tag) {
        stack.push({ tag, content: [] });
      }
    }
  }

  close(0);
  // A block schema's document needs a block: the empty document is one empty paragraph.
  if (root.length === 0 && fallback?.isPlot && fallback.default) {
    root.push(fallback.default.create([]));
  }
  return schema.doc(root);
};
