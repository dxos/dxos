//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { type Wordgard } from 'wordgard/editor';
import { type GardState } from 'wordgard/state';

import * as Icon from '@dxos/react-ui/Icon';
import * as Popover from '@dxos/react-ui/Popover';

import { type SuggestionRequest, suggestions } from '../../extensions/index.ts';

/** One entry of a suggestion list. */
export type SuggestionItem = {
  id: string;
  label: string;
  icon?: string;
  /** Replaces the request's range (see `applySuggestion`). */
  apply: (editor: Wordgard, request: SuggestionRequest) => void;
};

export type UseSuggestionsProps = {
  /** Characters that open the list when typed at the start of a word. */
  triggers: readonly string[];
  /** The items offered for the trigger and query typed so far. */
  getItems: (request: Pick<SuggestionRequest, 'trigger' | 'query'>) => SuggestionItem[];
};

export type UseSuggestions = {
  /** The editor extension that opens the list; pass it to `DocumentEditor.View`. */
  extension: GardState.Extension;
} & SuggestionPopoverProps;

/**
 * The state of a suggestion list: which request it is open for, its items and the highlighted one.
 * The list keeps the editor focused; arrow keys move the highlight and Enter or Tab applies it.
 */
export const useSuggestions = ({ triggers, getItems }: UseSuggestionsProps): UseSuggestions => {
  const [request, setRequest] = useState<SuggestionRequest>();
  const [current, setCurrent] = useState(0);
  const [editor, setEditor] = useState<Wordgard>();
  const items = useMemo(() => (request ? getItems(request) : []), [request, getItems]);

  // The extension is built once per trigger set; it reads the latest list through this ref.
  const stateRef = useRef({ request, items, current });
  stateRef.current = { request, items, current };

  // Content-keyed so an inline `triggers` array does not rebuild the extension (and the editor) every render.
  const triggersKey = triggers.join('\u0000');
  const { extension, dismiss } = useMemo(
    () =>
      suggestions({
        triggers: triggersKey.split('\u0000'),
        onChange: (next, editor) => {
          setEditor(editor);
          setRequest(next);
          if (!next || next.trigger !== stateRef.current.request?.trigger) {
            setCurrent(0);
          }
        },
        onKey: (key, editor) => {
          const { request, items, current } = stateRef.current;
          if (!request || items.length === 0) {
            return key === 'cancel';
          }
          switch (key) {
            case 'up':
              setCurrent(Math.max(0, current - 1));
              return true;
            case 'down':
              setCurrent(Math.min(items.length - 1, current + 1));
              return true;
            case 'select':
              items[Math.min(current, items.length - 1)].apply(editor, request);
              return true;
            case 'cancel':
              return true;
          }
        },
      }),
    [triggersKey],
  );

  // A shorter list after more typing keeps the highlight on a row that exists.
  useEffect(() => {
    setCurrent((current) => Math.min(current, Math.max(0, items.length - 1)));
  }, [items.length]);

  return {
    extension,
    request,
    items,
    current,
    onSelect: (item) => {
      if (editor && request) {
        item.apply(editor, request);
      }
    },
    // The popover closes itself on Escape and outside clicks; the editor must know, or the next keystroke reopens it.
    onClose: () => {
      if (editor) {
        dismiss(editor);
      } else {
        setRequest(undefined);
      }
    },
  };
};

export type SuggestionPopoverProps = {
  request: SuggestionRequest | undefined;
  items: SuggestionItem[];
  /** Index of the highlighted item. */
  current: number;
  onSelect: (item: SuggestionItem) => void;
  onClose: () => void;
};

/** The suggestion list, anchored below the trigger; the editor keeps the focus while it is open. */
export const SuggestionPopover = ({ request, items, current, onSelect, onClose }: SuggestionPopoverProps) => {
  const positioning = useMemo(
    () => ({ placement: 'bottom-start' as const, getAnchorRect: () => request?.anchor ?? null }),
    [request?.from, request?.anchor],
  );

  if (!request || items.length === 0) {
    return null;
  }

  return (
    <Popover.Root open autoFocus={false} onOpenChange={({ open }) => !open && onClose()} positioning={positioning}>
      <Popover.Content arrow={false} data-testid='document.suggestions'>
        <Popover.Body>
          {/* The body's gutter insets only the sides; the same inset above and below keeps the rows equally framed. */}
          <ul role='listbox' className='py-(--dx-gap-size)'>
            {items.map((item, index) => (
              <SuggestionRow key={item.id} item={item} current={index === current} onSelect={() => onSelect(item)} />
            ))}
          </ul>
        </Popover.Body>
      </Popover.Content>
    </Popover.Root>
  );
};

type SuggestionRowProps = { item: SuggestionItem; current: boolean; onSelect: () => void };

const SuggestionRow = ({ item, current, onSelect }: SuggestionRowProps) => {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (current) {
      // Instant, so held arrow keys do not stall behind a smooth scroll.
      ref.current?.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    }
  }, [current]);

  return (
    <li
      ref={ref}
      role='option'
      aria-selected={current}
      className='dx-menu-item'
      data-highlighted={current ? '' : undefined}
      // Keeps the focus (and the caret) in the editor, so the item applies where the trigger was typed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSelect}
    >
      {item.icon && <Icon.Icon icon={item.icon} />}
      <span className='dx-menu-item-text'>{item.label}</span>
    </li>
  );
};
