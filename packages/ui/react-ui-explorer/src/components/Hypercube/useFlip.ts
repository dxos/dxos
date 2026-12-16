//
// Copyright 2026 DXOS.org
//

import { type RefObject, useLayoutEffect, useRef } from 'react';

const DURATION = 320;
const ENTER_DELAY = 60;
const EASING = 'cubic-bezier(0.2, 0, 0, 1)';
const ENTER_OFFSET = 16;

type Box = { x: number; y: number; width: number; height: number };

export type UseFlipOptions = {
  /** Positions are taken relative to this element, so scrolling between commits does not read as movement. */
  contentRef: RefObject<HTMLElement | null>;
  /** Changes when the columns change; each change is one transition. */
  trigger: unknown;
  enabled: boolean;
  /** Runs when a transition starts (with `true`) and when every animation in it has finished (with `false`). */
  onTransition?: (running: boolean) => void;
};

/**
 * Animates cards between column layouts with FLIP.
 * Each card carries `data-flip-id` (a node id, or a list's group); a card whose id had a box in the previous layout
 * moves and resizes from that box, so a row clicked in a list grows into the focused card. A node that was only a row
 * still counts, because rows record their node id. Cards with no previous box fade in from their column's outer side.
 */
export const useFlip = ({ contentRef, trigger, enabled, onTransition }: UseFlipOptions) => {
  const previous = useRef<Map<string, Box> | null>(null);
  const onTransitionRef = useRef(onTransition);
  onTransitionRef.current = onTransition;

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) {
      return;
    }

    // Cancel what is still running so the boxes read below are the new layout, not a frame of the last transition.
    const cards = [...content.querySelectorAll<HTMLElement>('[data-flip-id]')];
    for (const card of cards) {
      card.getAnimations().forEach((animation) => animation.cancel());
    }

    const origin = content.getBoundingClientRect();
    const boxOf = (element: Element): Box => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height };
    };

    const next = new Map<string, Box>();
    for (const card of cards) {
      next.set(card.dataset.flipId ?? '', boxOf(card));
    }
    for (const row of content.querySelectorAll<HTMLElement>('[data-hypercube-item] [data-node-id]')) {
      const id = row.dataset.nodeId;
      if (id && !next.has(id)) {
        next.set(id, boxOf(row));
      }
    }

    const last = previous.current;
    previous.current = next;
    if (!last || !enabled) {
      return;
    }

    const animations: Animation[] = [];
    for (const card of cards) {
      const id = card.dataset.flipId ?? '';
      const from = last.get(id);
      const to = next.get(id);
      if (!to) {
        continue;
      }

      if (from) {
        const dx = from.x - to.x;
        const dy = from.y - to.y;
        const sx = to.width > 0 ? from.width / to.width : 1;
        const sy = to.height > 0 ? from.height / to.height : 1;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) {
          continue;
        }

        animations.push(
          card.animate(
            [
              { transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
              { transformOrigin: 'top left', transform: 'none' },
            ],
            { duration: DURATION, easing: EASING },
          ),
        );
      } else {
        const role = card.closest<HTMLElement>('[data-role]')?.dataset.role;
        const offset = role === 'ancestors' ? -ENTER_OFFSET : role === 'descendants' ? ENTER_OFFSET : 0;
        animations.push(
          card.animate(
            [
              { opacity: 0, transform: `translateX(${offset}px)` },
              { opacity: 1, transform: 'none' },
            ],
            { duration: DURATION, delay: ENTER_DELAY, easing: EASING, fill: 'backwards' },
          ),
        );
      }
    }

    if (animations.length === 0) {
      return;
    }

    onTransitionRef.current?.(true);
    let running = true;
    const end = () => {
      if (running) {
        running = false;
        onTransitionRef.current?.(false);
      }
    };
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(end);

    // Every start is matched by an end, even when a re-render supersedes the run with one that animates nothing.
    return end;
  }, [trigger, enabled]);
};
