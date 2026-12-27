//
// Copyright 2026 DXOS.org
//

import { type MouseEvent, useCallback, useMemo, useState } from 'react';

import type * as Focus from '../components/Focus/Focus.tsx';

export type SelectionMode = 'single' | 'multi';

export type UseSelectionModelOptions = {
  mode: SelectionMode;
  /** The selected ids, of which `single` keeps the last; omit it to let the hook hold them. */
  value?: ReadonlySet<string>;
  defaultValue?: ReadonlySet<string>;
  /** Called with every selected id, only when they change. */
  onSelect?: (value: ReadonlySet<string>) => void;
};

/**
 * What is selected in a collection, and how to change it. A container takes one as its optional `selection` prop:
 * without it the items only take focus.
 */
export type SelectionModel = {
  mode: SelectionMode;
  value: ReadonlySet<string>;
  /** Select exactly these ids; `single` keeps the last. */
  select: (ids: Iterable<string>) => void;
  /** Add the id, or remove it if it is selected. */
  toggle: (id: string) => void;
  /** Add these ids to the selection; `single` keeps the last. */
  extend: (ids: Iterable<string>) => void;
  clear: () => void;
  /** The item's `aria-selected` and click: a plain click selects it alone, Cmd/Ctrl toggles it and Shift adds it. */
  bind: (id: string) => Pick<Required<Focus.ItemBinding>, 'aria-selected' | 'onClick'>;
};

const EMPTY: ReadonlySet<string> = new Set();

/** The selection model every collection shares; see {@link SelectionModel}. */
export const useSelectionModel = ({
  mode,
  value: valueProp,
  defaultValue = EMPTY,
  onSelect,
}: UseSelectionModelOptions): SelectionModel => {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const held = valueProp ?? internalValue;
  // The ids may have been given, or chosen while the mode was `multi`.
  const value = useMemo(() => (mode === 'single' && held.size > 1 ? new Set([...held].slice(-1)) : held), [mode, held]);

  const select = useCallback(
    (ids: Iterable<string>) => {
      const all = [...ids];
      const next = new Set(mode === 'single' ? all.slice(-1) : all);
      if (next.size === value.size && [...next].every((id) => value.has(id))) {
        return;
      }
      setInternalValue(next);
      onSelect?.(next);
    },
    [mode, value, onSelect],
  );

  return useMemo(() => {
    const extend = (ids: Iterable<string>) => select([...value, ...ids]);
    const toggle = (id: string) =>
      value.has(id) ? select([...value].filter((selected) => selected !== id)) : extend([id]);

    return {
      mode,
      value,
      select,
      toggle,
      extend,
      clear: () => select([]),
      bind: (id) => ({
        'aria-selected': value.has(id),
        'onClick': (event: MouseEvent) => {
          if (event.metaKey || event.ctrlKey) {
            toggle(id);
          } else if (event.shiftKey) {
            extend([id]);
          } else {
            select([id]);
          }
        },
      }),
    };
  }, [mode, value, select]);
};
