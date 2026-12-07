//
// Copyright 2026 DXOS.org
//

/** The CSS highlights changed tokens are drawn with; a highlight colours text without touching the highlighter's DOM. */
const NAMES = { '-': 'code-index-removed', '+': 'code-index-added' } as const;

const registry = new Map<'-' | '+', Highlight>();

/** The highlight for one side, registered with its style on first use. */
const highlightFor = (op: '-' | '+'): Highlight => {
  const known = registry.get(op);
  if (known) {
    return known;
  }
  if (registry.size === 0) {
    const element = document.createElement('style');
    // GitHub's word-level emphasis colours, translucent so they read over both themes' line backgrounds.
    element.textContent = [
      `::highlight(${NAMES['-']}) { background-color: rgb(255 129 130 / 0.45); }`,
      `::highlight(${NAMES['+']}) { background-color: rgb(46 160 67 / 0.4); }`,
    ].join('\n');
    document.head.appendChild(element);
  }
  const highlight = new Highlight();
  CSS.highlights.set(NAMES[op], highlight);
  registry.set(op, highlight);
  return highlight;
};

/**
 * Marks `[from, to)` columns of the text inside `element` as a changed token of a removed (`-`) or
 * added (`+`) line. Returns a function that takes the marks away again.
 */
export const markColumns = (
  element: HTMLElement,
  op: '-' | '+',
  marks: readonly (readonly [number, number])[],
): (() => void) => {
  if (marks.length === 0 || typeof Highlight === 'undefined') {
    return () => undefined;
  }
  const nodes: { readonly node: Text; readonly offset: number }[] = [];
  let length = 0;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text) {
      nodes.push({ node, offset: length });
      length += node.data.length;
    }
  }
  const at = (column: number) => {
    const found = nodes.findLast((entry) => entry.offset <= column) ?? nodes[0];
    return found && { node: found.node, offset: Math.min(column - found.offset, found.node.data.length) };
  };
  const ranges = marks.flatMap(([from, to]) => {
    const start = at(from);
    const end = at(to);
    if (!start || !end) {
      return [];
    }
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    return [range];
  });
  const highlight = highlightFor(op);
  for (const range of ranges) {
    highlight.add(range);
  }
  return () => {
    for (const range of ranges) {
      highlight.delete(range);
    }
  };
};
