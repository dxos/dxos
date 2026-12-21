//
// Copyright 2026 DXOS.org
//

import { type FocusEvent, type MouseEvent, useCallback, useEffect, useRef, useState } from 'react';

import { FOCUS_MOVER_ATTR } from '@dxos/react-focus';

export type ListSelectionMode = 'single' | 'multi';

type SingleValue = string | undefined;
type MultiValue = ReadonlySet<string>;

type ValueFor<M extends ListSelectionMode> = M extends 'single' ? SingleValue : MultiValue;

export type UseListSelectionOptions<M extends ListSelectionMode = ListSelectionMode> = {
  mode: M;
  /** Controlled selected id (single mode) or set of ids (multi mode). */
  value?: ValueFor<M>;
  defaultValue?: ValueFor<M>;
  onValueChange?: (next: ValueFor<M>) => void;
  /**
   * Selection follows focus. Defaults to `true` for single-select (matches the WAI-ARIA
   * listbox pattern) and `false` for multi-select (focus and toggle are separate gestures).
   */
  followsFocus?: boolean;
};

export type SelectionItemBinding = {
  selected: boolean;
  toggle: () => void;
  /** Spread onto the row element to bind click + focus + ARIA. */
  rowProps: {
    'aria-selected': boolean;
    'onClick': (event: MouseEvent) => void;
    'onFocus'?: (event: FocusEvent) => void;
  };
};

export type UseListSelectionReturn = {
  bind: (id: string, opts?: { disabled?: boolean }) => SelectionItemBinding;
  /**
   * Clear the selection (single: `undefined`; multi: empty set). A no-op — no emission — when
   * nothing is selected, so repeated invocations (e.g. Escape presses) emit at most once.
   */
  clear: () => void;
  /**
   * Add ids to the selection, keeping the rest (e.g. Shift+Arrow). Single mode selects the last of them. No emission
   * when all of them are already selected.
   */
  extend: (ids: Iterable<string>) => void;
  /**
   * Select exactly these ids. The caller passes them because the hook does not know the collection. A no-op in single
   * mode, and no emission when they are already the selection.
   */
  selectAll: (ids: Iterable<string>) => void;
};

const isMulti = (value: SingleValue | MultiValue): value is MultiValue => value instanceof Set;

/**
 * Selection aspect for list-shaped surfaces. Owns single- or multi-select state with
 * controllable value semantics; emits `aria-selected` + click/focus handlers per row.
 *
 * `single` mode: at most one selected id, selection follows focus by default. Matches the
 * `Listbox` behaviour and the WAI-ARIA listbox single-select pattern.
 *
 * `multi` mode: tracks a `Set<string>`. Selection does NOT follow focus by default — multi
 * select usually pairs with an explicit toggle affordance (checkbox or keyboard Space) rather
 * than implicit focus-tracking.
 */
export const useListSelection: {
  <M extends ListSelectionMode>(opts: UseListSelectionOptions<M>): UseListSelectionReturn;
} = (opts) => {
  const { mode, value, defaultValue, onValueChange, followsFocus } = opts;

  // Latches whenever the consumer passes the `value` prop key (even as undefined). A controlled
  // single-select consumer (`selectedId: string | undefined`) must be able to clear to undefined
  // without the row falling back to stale internal state — `useControllableState` keys on the
  // value's presence and mishandles that case, so we mirror useListDisclosure's hand-rolled controller here.
  const wasControlledRef = useRef(Object.prototype.hasOwnProperty.call(opts, 'value'));
  if (Object.prototype.hasOwnProperty.call(opts, 'value')) {
    wasControlledRef.current = true;
  }
  const isControlled = wasControlledRef.current;

  const [internalValue, setInternalValue] = useState<SingleValue | MultiValue>(() => defaultValue);

  useEffect(() => {
    if (isControlled) {
      setInternalValue(value);
    }
  }, [isControlled, value]);

  const resolvedValue = isControlled ? value : internalValue;

  // One mouse press selects twice before the next render — focus-follow, then click — while a
  // controlled `value` is still stale, so single-select dedupes consecutive emissions. The ref
  // re-syncs to the resolved value each render, so a consumer that rejects the change is emitted
  // to again rather than silenced.
  const emittedRef = useRef<SingleValue | MultiValue>(resolvedValue);
  useEffect(() => {
    emittedRef.current = resolvedValue;
  });

  const setResolvedValue = useCallback(
    (next: SingleValue | MultiValue) => {
      if (mode !== 'multi' && next === emittedRef.current) {
        return;
      }
      emittedRef.current = next;
      if (!isControlled) {
        setInternalValue(next);
      }
      onValueChange?.(next as ValueFor<typeof mode>);
    },
    [isControlled, onValueChange, mode],
  );

  const isSelected = useCallback(
    (id: string) => {
      if (mode === 'multi') {
        return isMulti(resolvedValue) && resolvedValue.has(id);
      }
      return resolvedValue === id;
    },
    [mode, resolvedValue],
  );

  const setSelected = useCallback(
    (id: string, selected: boolean) => {
      if (mode === 'multi') {
        const current = isMulti(resolvedValue) ? resolvedValue : new Set<string>();
        const next = new Set(current);
        if (selected) {
          next.add(id);
        } else {
          next.delete(id);
        }
        setResolvedValue(next);
      } else {
        setResolvedValue(selected ? id : undefined);
      }
    },
    [mode, resolvedValue, setResolvedValue],
  );

  const clear = useCallback(() => {
    if (mode === 'multi') {
      if (isMulti(resolvedValue) && resolvedValue.size > 0) {
        setResolvedValue(new Set());
      }
    } else if (resolvedValue !== undefined) {
      setResolvedValue(undefined);
    }
  }, [mode, resolvedValue, setResolvedValue]);

  const extend = useCallback(
    (ids: Iterable<string>) => {
      if (mode === 'multi') {
        const current = isMulti(resolvedValue) ? resolvedValue : new Set<string>();
        const next = new Set([...current, ...ids]);
        if (next.size > current.size) {
          setResolvedValue(next);
        }
      } else {
        const last = [...ids].at(-1);
        if (last !== undefined) {
          setResolvedValue(last);
        }
      }
    },
    [mode, resolvedValue, setResolvedValue],
  );

  const selectAll = useCallback(
    (ids: Iterable<string>) => {
      if (mode !== 'multi') {
        return;
      }
      const current = isMulti(resolvedValue) ? resolvedValue : new Set<string>();
      const next = new Set(ids);
      if (next.size !== current.size || [...next].some((id) => !current.has(id))) {
        setResolvedValue(next);
      }
    },
    [mode, resolvedValue, setResolvedValue],
  );

  const followFocusDefault = mode === 'single';
  const trackFocus = followsFocus ?? followFocusDefault;

  const bind = useCallback(
    (id: string, { disabled }: { disabled?: boolean } = {}): SelectionItemBinding => {
      const selected = isSelected(id);
      return {
        selected,
        toggle: () => {
          if (!disabled) {
            setSelected(id, mode === 'multi' ? !selected : true);
          }
        },
        rowProps: {
          'aria-selected': selected,
          'onClick': () => {
            if (disabled) {
              return;
            }
            setSelected(id, mode === 'multi' ? !selected : true);
          },
          ...(trackFocus && {
            onFocus: (event: FocusEvent) => {
              if (disabled || selected) {
                return;
              }
              // Selection follows focus only while navigating *between* options within the list.
              // Focus entering the list from outside (e.g. a popover auto-focusing on open) must
              // not change selection, or it would clobber the controlled value when entry focus
              // lands on a non-selected option. Detect entry via `relatedTarget`: a synthetic event
              // without DOM context (unit tests) falls through to the original follow-focus path.
              // The collection is the arrow-key group when there is one, so a board's columns (each a listbox) count as one.
              const container =
                event.currentTarget?.closest?.(`[${FOCUS_MOVER_ATTR}]`) ??
                event.currentTarget?.closest?.('[role="listbox"],[role="list"],[role="grid"]');
              if (container && !container.contains(event.relatedTarget)) {
                return;
              }
              setSelected(id, true);
            },
          }),
        },
      };
    },
    [isSelected, mode, setSelected, trackFocus],
  );

  return { bind, clear, extend, selectAll };
};
