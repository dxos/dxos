//
// Copyright 2026 DXOS.org
//

/** What an Alt+click comments on: a tree node or a card as a whole, or one line of a card's code. */
export type Anchor = {
  readonly id: string;
  readonly label: string;
  readonly path?: string;
  /** The file's line, when the click was on code that is the file's own lines (not a signature or a diff). */
  readonly line?: number;
};

/** The attributes a card puts on its body so a click inside it knows which file and line it shows. */
export const CODE_PATH = 'data-code-path';
export const CODE_LINE = 'data-code-line';

/** Gutter numbers and diff markers are not the code's text, so they count no lines. */
const NOT_CODE = '.linenumber, .select-none';

/**
 * Which line of `code` a caret at `offset` in `node` is on, counted from 0: by the newlines before it,
 * or by its line element where each line is one (`[data-reference-line]`, which holds no newline).
 */
export const lineIndexAt = (code: Element, node: Node, offset: number): number | undefined => {
  const lineElement = (node instanceof Element ? node : node.parentElement)?.closest('[data-reference-line]');
  if (lineElement && code.contains(lineElement)) {
    const index = [...code.querySelectorAll('[data-reference-line]')].indexOf(lineElement);
    return index >= 0 ? index : undefined;
  }
  let newlines = 0;
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    if (current.parentElement?.closest(NOT_CODE)) {
      continue;
    }
    const text = current.textContent ?? '';
    if (current === node) {
      return newlines + (text.slice(0, offset).match(/\n/g)?.length ?? 0);
    }
    newlines += text.match(/\n/g)?.length ?? 0;
  }
  return undefined;
};

/** What an Alt+click on `target` (with the caret the click landed on, if any) comments on. */
export const anchorAt = (
  target: Element,
  caret?: { readonly node: Node; readonly offset: number },
): Anchor | undefined => {
  const row = target.closest('[data-tree-row][data-object-id]');
  if (row) {
    const id = row.getAttribute('data-object-id') ?? '';
    const label = row.querySelector('.dx-tree-item-text')?.textContent?.trim() || id;
    return { id, label };
  }
  const card = target.closest('[data-card-id]');
  if (!card) {
    return undefined;
  }
  const id = card.getAttribute('data-card-id') ?? '';
  const label = card.querySelector('[data-testid=tree-card-title]')?.textContent?.trim() || id;
  const body = card.querySelector(`[${CODE_PATH}]`);
  const path = body?.getAttribute(CODE_PATH) ?? undefined;
  const first = Number(body?.getAttribute(CODE_LINE));
  // Only the file's own lines are numbered as the file numbers them; a signature or a diff is not.
  const code = target.closest('[data-testid=tree-card-code]');
  const index = code && caret && Number.isFinite(first) ? lineIndexAt(code, caret.node, caret.offset) : undefined;
  return { id, label, path, line: index === undefined ? undefined : first + index };
};

/** A click on a card's gutter number: a comment on that line of the file, as the gutter numbers it. */
export const gutterAnchorAt = (target: Element): Anchor | undefined => {
  const number = target.closest('.linenumber');
  const card = number?.closest('[data-card-id]');
  const path = card?.querySelector(`[${CODE_PATH}]`)?.getAttribute(CODE_PATH);
  const line = Number(number?.textContent?.trim());
  if (!number?.closest('[data-testid=tree-card-code]') || !card || !path || !Number.isInteger(line)) {
    return undefined;
  }
  const id = card.getAttribute('data-card-id') ?? '';
  const label = card.querySelector('[data-testid=tree-card-title]')?.textContent?.trim() || id;
  return { id, label, path, line };
};

/** The anchor as a comment names it: `Box (packages/lib/src/Box.ts:12)`. */
export const describeAnchor = (anchor: Anchor): string =>
  anchor.path === undefined
    ? `\`${anchor.label}\` (${anchor.id})`
    : `\`${anchor.label}\` (${anchor.path}${anchor.line === undefined ? '' : `:${anchor.line}`})`;
