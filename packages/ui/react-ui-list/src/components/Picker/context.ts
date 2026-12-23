//
// Copyright 2026 DXOS.org
//

import * as Hooks from '@dxos/react-ui/Hooks';

// Two contexts (Item / Input) instead of one — performance optimization
// from the original SearchList: items don't subscribe to query / input
// state, so typing in the input doesn't re-render every option.
//
// Kept out of `Picker.tsx` (and not re-exported from it): react-refresh only fast-refreshes a module
// whose exports are all components, so contexts and hooks exported beside them force a full page
// reload on every edit.

/** Stable: items subscribe to selection, registry. Doesn't change on query. */
export type PickerItemContextValue = {
  /** Currently highlighted item value (virtual; not browser focus). */
  selectedValue: string | undefined;
  /** Update the highlighted value (e.g. arrow keys, hover). */
  onSelectedValueChange: (value: string | undefined) => void;
  /** Register an item for keyboard nav + DOM-order traversal. */
  registerItem: (
    value: string,
    element: HTMLElement | null,
    onSelect: (() => void) | undefined,
    disabled?: boolean,
  ) => void;
  /** Unregister an item. */
  unregisterItem: (value: string) => void;
  /** Set the element that holds the items, or clear it with `null`. */
  registerListbox: (element: HTMLElement | null) => void;
};

/** DOM ids of the highlighted item and of the listbox that holds it. */
export type PickerHighlight = { itemId?: string; listboxId?: string };

/** Volatile: input subscribes to selection + the input keyboard helpers. */
export type PickerInputContextValue = {
  /** Currently highlighted item value. */
  selectedValue: string | undefined;
  /** Update the highlighted value. */
  onSelectedValueChange: (value: string | undefined) => void;
  /** Get registered item values in DOM order (excludes disabled). */
  getItemValues: () => string[];
  /** Trigger the highlighted item's `onSelect`. */
  triggerSelect: () => void;
  /** What the input points assistive technology at. */
  highlight: PickerHighlight;
};

export const [PickerItemContextProvider, usePickerItemContext] =
  Hooks.createContext<PickerItemContextValue>('PickerItem');

export const [PickerInputContextProvider, usePickerInputContext] =
  Hooks.createContext<PickerInputContextValue>('PickerInput');
