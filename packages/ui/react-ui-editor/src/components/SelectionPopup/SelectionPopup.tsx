//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { FLOATING_GUTTER, floatingTop } from '../Editor/floating.ts';

/** The ends of selected text, as positions in the editor's document. */
export type SelectedRange = { from: number; to: number };

export type SelectionPopupProps = Util.ThemedClassName<
  PropsWithChildren<{
    /** The editable element, whose focus and selection the popup follows. */
    'content': HTMLElement;
    /** The element that scrolls the text; the popup hides while the selection is scrolled out of it. */
    'scroller': HTMLElement;
    /** The selected text the popup can act on, if any; read as the selection changes, so it need not be stable. */
    'getSelection': () => SelectedRange | undefined;
    'data-testid'?: string;
  }>
>;

/** The box around the selected text, in the window. */
const getSelectionRect = (content: HTMLElement): DOMRect | undefined => {
  const selection = content.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0 || !content.contains(selection.anchorNode)) {
    return undefined;
  }
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  return rect.width > 0 || rect.height > 0 ? rect : undefined;
};

/**
 * A popup beside the selected text of an editor of any kind: it reads the browser's own selection. It waits for the end
 * of a drag, and closes on Escape, when the selection empties and when the focus leaves the text. A press on it leaves
 * the focus, and so the selection, in the editor.
 */
export const SelectionPopup = ({
  classNames,
  children,
  content,
  scroller,
  getSelection,
  'data-testid': testId,
}: SelectionPopupProps) => {
  const [open, setOpen] = useState(false);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>();

  // Read through a ref: following them would restart the effect below, which would forget an Escape as the popup closes.
  const latest = useRef({ element, getSelection });
  latest.current = { element, getSelection };

  useEffect(() => {
    const document = content.ownerDocument;
    let frame = 0;
    let pressed = false;
    let dismissed: SelectedRange | undefined;
    // A frame later: an editor takes the browser's selection into its own state after the event.
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { element, getSelection } = latest.current;
        const selection = getSelection();
        // Compared, since the browser reports a selection late: the one Escape closed may be reported after it.
        if (dismissed?.from !== selection?.from || dismissed?.to !== selection?.to) {
          dismissed = undefined;
        }
        const active = document.activeElement;
        const focused = active === content || !!element?.contains(active);
        setOpen(!pressed && !dismissed && focused && !!selection);
      });
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (event.button === 0 && event.target instanceof Node && content.contains(event.target)) {
        pressed = true;
        schedule();
      }
    };
    // Dragging selected text ends in a cancel rather than an up.
    const handlePointerEnd = () => {
      if (pressed) {
        pressed = false;
        schedule();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismissed = latest.current.getSelection();
        // Its buttons go away with it, and the focus with them.
        if (latest.current.element?.contains(document.activeElement)) {
          content.focus({ preventScroll: true });
        }
        schedule();
      }
    };

    schedule();
    document.addEventListener('selectionchange', schedule);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('pointerup', handlePointerEnd, true);
    document.addEventListener('pointercancel', handlePointerEnd, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', schedule);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointerup', handlePointerEnd, true);
      document.removeEventListener('pointercancel', handlePointerEnd, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [content]);

  useLayoutEffect(() => {
    const window = content.ownerDocument.defaultView;
    if (!window || !element) {
      setPosition(undefined);
      return;
    }
    // Measured every frame while shown: the text is moved by scrolling, by layout and by edits, a peer's included.
    let frame = 0;
    const place = () => {
      const anchor = getSelectionRect(content);
      const bounds = scroller.getBoundingClientRect();
      if (!anchor || anchor.bottom <= bounds.top || anchor.top >= bounds.bottom) {
        setPosition(undefined);
      } else {
        const { width, height } = element.getBoundingClientRect();
        const top = floatingTop({ side: 'top', anchor, height, viewport: window.innerHeight, bounds });
        const end = window.innerWidth - FLOATING_GUTTER - width;
        const left = Math.max(FLOATING_GUTTER, Math.min(anchor.left + (anchor.width - width) / 2, end));
        setPosition((position) => (position?.left === left && position.top === top ? position : { left, top }));
      }
      frame = window.requestAnimationFrame(place);
    };
    place();
    return () => window.cancelAnimationFrame(frame);
  }, [content, scroller, element]);

  if (!open) {
    return null;
  }

  return createPortal(
    <div
      data-surface='popup'
      data-testid={testId}
      className={mx(
        'dx-popup fixed p-0 min-w-0 max-w-[calc(100vw-0.5rem)]',
        // A toolbar insets its ends further than its height; without that its buttons are framed evenly.
        '[&_.dx-toolbar]:px-0',
        // Hidden until it is placed, so it is never seen at the window's corner.
        !position && 'invisible',
        classNames,
      )}
      style={position}
      onMouseDown={(event) => event.preventDefault()}
      ref={setElement}
    >
      {children}
    </div>,
    content.ownerDocument.body,
  );
};

SelectionPopup.displayName = 'SelectionPopup';
