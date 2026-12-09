//
// Copyright 2026 DXOS.org
//

import { type RefObject, useEffect, useRef } from 'react';

import { identifierAt } from '../identifier.ts';
import { type Peek, makePeeker } from '../peek.ts';

/** The CSS highlight the hovered link is drawn with; a highlight underlines without touching the highlighter's DOM. */
const HIGHLIGHT = 'code-index-reference';

let styled = false;
const mountStyle = () => {
  if (!styled) {
    styled = true;
    const element = document.createElement('style');
    element.textContent = `::highlight(${HIGHLIGHT}) { text-decoration: underline; text-underline-offset: 2px; }`;
    document.head.appendChild(element);
  }
};

/** The attribute that marks a part of a card that is no code, such as its relation lists: nothing in it is a reference. */
export const NO_REFERENCES = 'data-no-references';

/** Line numbers, diff markers, comments and strings are text in the code but no reference. */
const SKIP = `.linenumber, .select-none, .token.comment, .token.string, .token.template-string, [${NO_REFERENCES}]`;

/** Whether text inside `element` can be a reference, rather than a line number, a comment or a card's own chrome. */
export const isReferenceText = (element: Element): boolean => !element.closest(SKIP);

/** A line of code as one string, with each text node's offset in it, so a word split across tokens reads whole. */
const textOf = (scope: Element) => {
  const nodes: { readonly node: Text; readonly offset: number }[] = [];
  let text = '';
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text && node.parentElement && isReferenceText(node.parentElement)) {
      nodes.push({ node, offset: text.length });
      text += node.data;
    }
  }
  return { text, nodes };
};

const caretAt = (x: number, y: number): { readonly node: Node; readonly offset: number } | undefined => {
  if (typeof document.caretPositionFromPoint === 'function') {
    const position = document.caretPositionFromPoint(x, y);
    return position ? { node: position.offsetNode, offset: position.offset } : undefined;
  }
  const range = document.caretRangeFromPoint(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : undefined;
};

type Link = { readonly range: Range; readonly name: string };

/** The reference under the pointer inside `container`, if any. */
const linkAt = (container: HTMLElement, x: number, y: number): Link | undefined => {
  const caret = caretAt(x, y);
  if (!caret || !(caret.node instanceof Text) || !container.contains(caret.node)) {
    return undefined;
  }
  // The caret lands in the nearest text even past a line's end; only a word actually under the pointer is a link.
  const element = caret.node.parentElement;
  if (!element || !isReferenceText(element)) {
    return undefined;
  }
  // A diff line is its own element with no newline between it and the next, so it bounds the chain itself.
  const scope = element.closest('[data-reference-line]') ?? container;
  const { text, nodes } = textOf(scope);
  const entry = nodes.find(({ node }) => node === caret.node);
  if (!entry) {
    return undefined;
  }
  const found = identifierAt(text, entry.offset + caret.offset);
  if (!found) {
    return undefined;
  }
  const locate = (offset: number, end: boolean) => {
    const owner =
      nodes.findLast(({ node, offset: start }) => (end ? start < offset : start <= offset) && node.data.length > 0) ??
      nodes[0];
    return { node: owner.node, offset: offset - owner.offset };
  };
  const from = locate(found.start, false);
  const to = locate(found.end, true);
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  const box = range.getBoundingClientRect();
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) {
    return undefined;
  }
  return { range, name: found.path.join('.') };
};

const isModified = (event: { readonly metaKey: boolean; readonly ctrlKey: boolean }) => event.metaKey || event.ctrlKey;

/** What a popup over a peeked name tells the links: the pointer is in it, or has left it. */
export type PeekHandle = { readonly enter: () => void; readonly exit: () => void };

/**
 * Makes identifiers in the code under `containerRef` links while ⌘ (or Ctrl) is held: the one under the
 * pointer is underlined, and a ⌘-click calls `onOpen` with its dotted path. A plain click is left alone.
 * Resting on one calls `onPeek` with it, and `onPeek(undefined)` once it should close.
 */
export const useReferenceLinks = (
  containerRef: RefObject<HTMLElement | null>,
  onOpen: ((name: string) => void) | undefined,
  onPeek?: (peek: Peek | undefined) => void,
): PeekHandle => {
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const onPeekRef = useRef(onPeek);
  onPeekRef.current = onPeek;
  const enabled = onOpen !== undefined;
  const peekerRef = useRef<ReturnType<typeof makePeeker> | undefined>(undefined);
  if (!peekerRef.current) {
    peekerRef.current = makePeeker((peek) => onPeekRef.current?.(peek));
  }
  const peeker = peekerRef.current;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) {
      return;
    }
    mountStyle();
    let pointer: { x: number; y: number } | undefined;
    let shown: Range | undefined;

    const show = (link: Link | undefined) => {
      if (shown && (!link || shown !== link.range)) {
        CSS.highlights.get(HIGHLIGHT)?.delete(shown);
        shown = undefined;
      }
      if (link) {
        shown = link.range;
        const highlight = CSS.highlights.get(HIGHLIGHT);
        if (highlight) {
          highlight.add(link.range);
        } else {
          CSS.highlights.set(HIGHLIGHT, new Highlight(link.range));
        }
      }
      container.style.cursor = link ? 'pointer' : '';
      if (link) {
        const box = link.range.getBoundingClientRect();
        peeker.hover(link.name, { left: box.left, top: box.top, bottom: box.bottom });
      } else {
        peeker.leave();
      }
    };

    const update = (modified: boolean) =>
      show(modified && pointer ? linkAt(container, pointer.x, pointer.y) : undefined);

    const handleMove = (event: MouseEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      update(isModified(event));
    };
    const handleLeave = () => {
      pointer = undefined;
      show(undefined);
    };
    // Pressing or releasing ⌘ over a still pointer shows or hides the link without a move.
    const handleKey = (event: KeyboardEvent) => update(isModified(event));
    const handleBlur = () => show(undefined);
    const handleClick = (event: MouseEvent) => {
      if (!isModified(event) || event.button !== 0) {
        return;
      }
      const link = linkAt(container, event.clientX, event.clientY);
      if (link) {
        event.preventDefault();
        event.stopPropagation();
        peeker.close();
        onOpenRef.current?.(link.name);
      }
    };

    container.addEventListener('mousemove', handleMove);
    container.addEventListener('mouseleave', handleLeave);
    container.addEventListener('click', handleClick);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('keyup', handleKey);
    window.addEventListener('blur', handleBlur);
    return () => {
      show(undefined);
      peeker.close();
      container.removeEventListener('mousemove', handleMove);
      container.removeEventListener('mouseleave', handleLeave);
      container.removeEventListener('click', handleClick);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('keyup', handleKey);
      window.removeEventListener('blur', handleBlur);
    };
  }, [containerRef, enabled]);
  return { enter: peeker.enter, exit: peeker.exit };
};
