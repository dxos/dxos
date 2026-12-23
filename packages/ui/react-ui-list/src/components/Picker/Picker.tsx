//
// Copyright 2026 DXOS.org
//

// `Picker` — generic listbox-with-input compound implementing the
// WAI-ARIA combobox keyboard pattern. Search / filtering live one layer
// up in `@dxos/react-ui-search`.
//
// The two contexts (Input / Item) are split so items don't re-render on
// every keystroke and the input doesn't re-render on every (un)register.

import { ark } from '@ark-ui/react/factory';
import React, {
  type ChangeEvent,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type PropsWithChildren,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { listTheme } from '../List.theme.ts';
import {
  PickerInputContextProvider,
  PickerItemContextProvider,
  usePickerInputContext,
  usePickerItemContext,
} from './context.ts';

const styles = listTheme.styles();

type ItemData = {
  element: HTMLElement;
  disabled?: boolean;
  onSelect?: () => void;
};

//
// Root
//

type PickerRootProps = PropsWithChildren<{
  /**
   * When the item set changes, snap the highlight back to the first item (command-palette behavior),
   * instead of only re-selecting when the current selection disappears. Use for type-to-filter lists so
   * the top result stays highlighted as results update. Does not fire on keyboard navigation (which
   * changes the selection, not the item set). Defaults to false.
   */
  resetSelectionOnChange?: boolean;
}>;

const PickerRoot = ({ children, resetSelectionOnChange = false }: PickerRootProps) => {
  const [selectedValue, setSelectedValue] = useState<string | undefined>(undefined);
  const itemsRef = useRef<Map<string, ItemData>>(new Map());
  // Bumped on every (un)register to retrigger auto-select.
  const [itemVersion, setItemVersion] = useState(0);
  // Tracks the last-seen item set so a reset fires only when items change, not on selection change.
  const prevItemVersionRef = useRef(itemVersion);

  // Auto-select the first non-disabled item when the current selection is gone or disabled — or, when
  // `resetSelectionOnChange`, whenever the item set itself changes.
  useEffect(() => {
    const itemsChanged = prevItemVersionRef.current !== itemVersion;
    prevItemVersionRef.current = itemVersion;

    const current = selectedValue !== undefined ? itemsRef.current.get(selectedValue) : undefined;
    const isValid = current !== undefined && !current.disabled;
    if ((!isValid || (resetSelectionOnChange && itemsChanged)) && itemsRef.current.size > 0) {
      const entries = Array.from(itemsRef.current.entries()).filter(([, data]) => !data.disabled);
      if (entries.length > 0) {
        entries.sort(([, a], [, b]) => {
          const position = a.element.compareDocumentPosition(b.element);
          if (position & Node.DOCUMENT_POSITION_FOLLOWING) {
            return -1;
          }
          if (position & Node.DOCUMENT_POSITION_PRECEDING) {
            return 1;
          }
          return 0;
        });
        const firstValue = entries[0]?.[0];
        if (firstValue !== undefined && firstValue !== selectedValue) {
          setSelectedValue(firstValue);
        }
      } else if (selectedValue !== undefined) {
        setSelectedValue(undefined);
      }
    }
  }, [itemVersion, selectedValue, resetSelectionOnChange]);

  // Scrolled here rather than by each item, so a custom item that registers through `usePickerItemContext`
  // follows the highlight too. Instant, as a native listbox: a smooth scroll restarts on every key repeat.
  useEffect(() => {
    if (selectedValue !== undefined) {
      itemsRef.current.get(selectedValue)?.element.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedValue]);

  // Focus stays on the input, so a screen reader learns of the highlight only from the ids the input points at.
  const pickerId = useId();
  const itemCountRef = useRef(0);
  const [listboxId, setListboxId] = useState<string>();
  const [itemId, setItemId] = useState<string>();
  useEffect(() => {
    setItemId(selectedValue !== undefined ? itemsRef.current.get(selectedValue)?.element.id : undefined);
  }, [selectedValue, itemVersion]);

  const registerListbox = useCallback(
    (element: HTMLElement | null) => {
      if (element) {
        element.id ||= `${pickerId}-listbox`;
      }
      setListboxId(element?.id);
    },
    [pickerId],
  );

  const registerItem = useCallback(
    (value: string, element: HTMLElement | null, onSelect: (() => void) | undefined, disabled?: boolean) => {
      if (element) {
        // Set here rather than by `Picker.Item`, so that custom items have one too.
        element.id ||= `${pickerId}-item-${itemCountRef.current++}`;
        itemsRef.current.set(value, { element, onSelect, disabled });
        setItemVersion((v) => v + 1);
      }
    },
    [pickerId],
  );

  const unregisterItem = useCallback((value: string) => {
    itemsRef.current.delete(value);
    setItemVersion((v) => v + 1);
  }, []);

  // DOM-order list of enabled item values.
  const getItemValues = useCallback(() => {
    return Array.from(itemsRef.current.entries())
      .filter(([, data]) => !data.disabled)
      .sort(([, a], [, b]) => {
        const position = a.element.compareDocumentPosition(b.element);
        return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : position & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0;
      })
      .map(([value]) => value);
  }, []);

  const triggerSelect = useCallback(() => {
    if (selectedValue !== undefined) {
      const item = itemsRef.current.get(selectedValue);
      item?.onSelect?.();
    }
  }, [selectedValue]);

  // Stable values items subscribe to.
  const itemContextValue = useMemo(
    () => ({
      selectedValue,
      onSelectedValueChange: setSelectedValue,
      registerItem,
      unregisterItem,
      registerListbox,
    }),
    [selectedValue, registerItem, unregisterItem, registerListbox],
  );

  // Volatile values the input subscribes to (keyboard helpers).
  const inputContextValue = useMemo(
    () => ({
      selectedValue,
      onSelectedValueChange: setSelectedValue,
      getItemValues,
      triggerSelect,
      highlight: { itemId, listboxId },
    }),
    [selectedValue, getItemValues, triggerSelect, itemId, listboxId],
  );

  return (
    <PickerInputContextProvider {...inputContextValue}>
      <PickerItemContextProvider {...itemContextValue}>{children}</PickerItemContextProvider>
    </PickerInputContextProvider>
  );
};

PickerRoot.displayName = 'Picker.Root';

//
// Input
//

type InputVariant = 'default' | 'subdued';

/**
 * What Escape does while the input holds a query: `clear` empties it and keeps the surface open,
 * `dismiss` leaves the key to the dialog or popover, which closes.
 */
type EscapeBehavior = 'clear' | 'dismiss';

type PickerInputProps = Util.ThemedClassName<
  Omit<ComponentPropsWithRef<'input'>, 'value'> & {
    /** Controlled input value. Caller owns this — e.g. binds to query state. */
    value?: string;
    /** Called on every keystroke with the new input string. */
    onValueChange?: (value: string) => void;
    /** Defaults to `clear`. */
    escapeBehavior?: EscapeBehavior;
    variant?: InputVariant;
    /** Adornments inside the input's frame (`Input`'s slots), e.g. a trailing search icon. */
    start?: ReactNode;
    end?: ReactNode;
  }
>;

const PickerInput = forwardRef<HTMLInputElement, PickerInputProps>(
  ({ value, onValueChange, onChange, onKeyDown, autoFocus, escapeBehavior = 'clear', ...props }, forwardedRef) => {
    const hasIosKeyboard = Hooks.useIosKeyboard();
    const { selectedValue, onSelectedValueChange, getItemValues, triggerSelect, highlight } =
      usePickerInputContext('Picker.Input');
    const inputRef = useRef<HTMLInputElement>(null);
    const shouldAutoFocus = !!autoFocus && !hasIosKeyboard;

    // React's `autoFocus` fires during commit, so a host that restores focus afterwards — a dialog's
    // focus trap, or the editor the palette was opened over — wins and the caret never reaches the
    // input. Claiming it again on the next frame is what makes a command palette typable on open.
    useEffect(() => {
      if (!shouldAutoFocus) {
        return;
      }

      const frame = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }, [shouldAutoFocus]);

    const handleChange = useCallback(
      (event: ChangeEvent<HTMLInputElement>) => {
        onValueChange?.(event.target.value);
        onChange?.(event);
      },
      [onValueChange, onChange],
    );

    const handleKeyDown = useCallback(
      (event: KeyboardEvent<HTMLInputElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) {
          return;
        }
        // Escape is claimed only while there is a query to clear, so an empty picker passes it to the
        // dialog or popover it sits in, which dismisses; `escapeBehavior='dismiss'` never claims it.
        // (The highlight is not cleared: the root re-selects the first item at once, which would make
        // Escape a no-op that still ate the key.)
        const clearOnEscape = () => {
          if (escapeBehavior === 'dismiss') {
            return;
          }
          if (event.currentTarget.value) {
            event.preventDefault();
            if (value === undefined) {
              event.currentTarget.value = '';
            }
            onValueChange?.('');
          }
        };

        const values = getItemValues();
        if (values.length === 0) {
          if (event.key === 'Escape') {
            clearOnEscape();
          }
          return;
        }

        const currentIndex = selectedValue !== undefined ? values.indexOf(selectedValue) : -1;

        switch (event.key) {
          case 'ArrowDown': {
            event.preventDefault();
            const nextIndex = currentIndex === -1 ? 0 : Math.min(currentIndex + 1, values.length - 1);
            const nextValue = values[nextIndex];
            if (nextValue !== undefined) {
              onSelectedValueChange(nextValue);
            }
            break;
          }
          case 'ArrowUp': {
            event.preventDefault();
            const prevIndex = currentIndex === -1 ? values.length - 1 : Math.max(currentIndex - 1, 0);
            const prevValue = values[prevIndex];
            if (prevValue !== undefined) {
              onSelectedValueChange(prevValue);
            }
            break;
          }
          case 'Enter': {
            if (selectedValue !== undefined) {
              event.preventDefault();
              triggerSelect();
            }
            break;
          }
          case 'Home': {
            event.preventDefault();
            const firstValue = values[0];
            if (firstValue !== undefined) {
              onSelectedValueChange(firstValue);
            }
            break;
          }
          case 'End': {
            event.preventDefault();
            const lastValue = values[values.length - 1];
            if (lastValue !== undefined) {
              onSelectedValueChange(lastValue);
            }
            break;
          }
          case 'Escape': {
            clearOnEscape();
            break;
          }
        }
      },
      [
        selectedValue,
        onSelectedValueChange,
        getItemValues,
        triggerSelect,
        onValueChange,
        onKeyDown,
        value,
        escapeBehavior,
      ],
    );

    // Only force-control when `value` is provided; otherwise leave the
    // input uncontrolled so it accepts keystrokes without `onValueChange`.
    return (
      <Field.Root>
        <Input.Root
          role='combobox'
          aria-autocomplete='list'
          aria-expanded={highlight.listboxId !== undefined}
          aria-controls={highlight.listboxId}
          aria-activedescendant={highlight.itemId}
          {...props}
          autoFocus={shouldAutoFocus}
          {...(value !== undefined && { value })}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          ref={(node: HTMLInputElement | null) => {
            inputRef.current = node;
            if (typeof forwardedRef === 'function') {
              forwardedRef(node);
            } else if (forwardedRef) {
              forwardedRef.current = node;
            }
          }}
        />
      </Field.Root>
    );
  },
);

PickerInput.displayName = 'Picker.Input';

//
// List
//

type PickerListProps = Util.ThemedClassName<{ asChild?: boolean; children?: ReactNode }>;

/** The listbox that holds the items. It registers itself, so the input can name it while it has no items. */
const PickerList = Util.slottable<HTMLDivElement, PickerListProps>(({ asChild, children, ...props }, forwardedRef) => {
  const { registerListbox } = usePickerItemContext('Picker.List');
  const internalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    registerListbox(internalRef.current);
    return () => registerListbox(null);
  }, [registerListbox]);

  return (
    <ark.div
      asChild={asChild}
      {...Util.composableProps<HTMLDivElement>(props, { role: 'listbox' })}
      ref={(node: HTMLDivElement | null) => {
        internalRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      }}
    >
      {children}
    </ark.div>
  );
});

PickerList.displayName = 'Picker.List';

//
// Item
//

type PickerItemProps = Util.ThemedClassName<{
  /** Unique identifier; used by the registry and DOM-order traversal. */
  value: string;
  /** Callback when the item is committed (click, or Enter while highlighted). */
  onSelect?: () => void;
  /** Disable the item — registry-visible but not focusable, not navigable, not clickable. */
  disabled?: boolean;
  asChild?: boolean;
  children?: ReactNode;
}>;

const PickerItem = Util.slottable<HTMLDivElement, PickerItemProps>(
  ({ value, onSelect, disabled, asChild, children, ...props }, forwardedRef) => {
    const { selectedValue, onSelectedValueChange, registerItem, unregisterItem } = usePickerItemContext('Picker.Item');
    const internalRef = useRef<HTMLDivElement>(null);

    const isSelected = selectedValue === value && !disabled;

    useEffect(() => {
      const element = internalRef.current;
      if (element) {
        registerItem(value, element, onSelect, disabled);
      }
      return () => unregisterItem(value);
    }, [value, onSelect, disabled, registerItem, unregisterItem]);

    const handleClick = useCallback(() => {
      if (disabled) {
        return;
      }
      onSelectedValueChange(value);
      onSelect?.();
    }, [disabled, value, onSelectedValueChange, onSelect]);

    // Keep focus on `Picker.Input`: any `tabIndex` (incl. `-1`) would
    // steal focus on click and break the input's arrow-key handler.
    const handleMouseDown = useCallback((event: ReactMouseEvent<HTMLElement>) => {
      event.preventDefault();
    }, []);

    return (
      <ark.div
        asChild={asChild}
        {...Util.composableProps<HTMLDivElement>(props, {
          classNames: styles.pickerItem({ class: mx(disabled && 'opacity-50 cursor-not-allowed') }),
          role: 'option',
        })}
        ref={(node: HTMLDivElement | null) => {
          internalRef.current = node;
          if (typeof forwardedRef === 'function') {
            forwardedRef(node);
          } else if (forwardedRef) {
            forwardedRef.current = node;
          }
        }}
        aria-selected={isSelected}
        aria-disabled={disabled}
        data-selected={isSelected}
        data-disabled={disabled}
        data-value={value}
        // Browser focus stays on the input; highlight is via `aria-selected`.
        tabIndex={-1}
        onMouseDown={handleMouseDown}
        onClick={handleClick}
      >
        {children}
      </ark.div>
    );
  },
);

PickerItem.displayName = 'Picker.Item';

export const Picker = {
  Root: PickerRoot,
  Input: PickerInput,
  List: PickerList,
  Item: PickerItem,
};

export type { EscapeBehavior, PickerInputProps, PickerItemProps, PickerListProps, PickerRootProps };
