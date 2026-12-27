//
// Copyright 2026 DXOS.org
//

import React, {
  type ComponentPropsWithoutRef,
  type ForwardRefExoticComponent,
  type RefAttributes,
  createContext,
  forwardRef,
  useContext,
  useMemo,
} from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as UiListbox from '@dxos/react-ui/Listbox';

type NextRootProps = ComponentPropsWithoutRef<typeof UiListbox.Root>;
type NextItemProps = ComponentPropsWithoutRef<typeof UiListbox.Item>;

// Lets an Item be addressed by `id`, as the current Listbox's are, while Ark needs the option object.
const OptionsContext = createContext<ReadonlyMap<string, UiListbox.Option>>(new Map());

//
// Root
//

type ListboxRootProps = Omit<NextRootProps, 'selectionMode' | 'value' | 'defaultValue' | 'onValueChange'> & {
  /**
   * Selected option id (controlled); going back to `undefined` clears the selection. Supplying any of
   * `value`/`defaultValue`/`onValueChange` makes the list single-selection; omitting all three selects nothing (`selectionMode='none'`), keeping zag's navigation. Multiple
   * selection, or a `useListSelection`-shaped value, goes through `listboxSelection` on `Listbox.Root`.
   */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Clicking the selected row clears the selection; makes the list deselectable. */
  onDeselect?: () => void;
};

/**
 * Listbox with the current Listbox's selection model: selection is opt-in and single, keyed by option `value`
 * (the current API's item `id`). Ark owns the selection state; keyboard navigation, typeahead and `aria-selected` are
 * zag's.
 */
const ListboxRoot: ForwardRefExoticComponent<ListboxRootProps & RefAttributes<HTMLDivElement>> = forwardRef<
  HTMLDivElement,
  ListboxRootProps
>(({ items, value, defaultValue, onValueChange, onDeselect, children, ...props }, forwardedRef) => {
  const controlled = Hooks.useIsControlled(value);
  const selectable = controlled || defaultValue !== undefined || onValueChange !== undefined;
  const options = useMemo(() => new Map(items.map((item) => [item.value, item])), [items]);
  return (
    <OptionsContext.Provider value={options}>
      <UiListbox.Root
        {...props}
        items={items}
        selectionMode={selectable ? 'single' : 'none'}
        value={value !== undefined ? [value] : controlled ? [] : undefined}
        defaultValue={defaultValue === undefined ? undefined : [defaultValue]}
        deselectable={onDeselect !== undefined}
        onValueChange={(next) => {
          const [selected] = next;
          if (selected === undefined) {
            onDeselect?.();
          } else {
            onValueChange?.(selected);
          }
        }}
        ref={forwardedRef}
      >
        {children}
      </UiListbox.Root>
    </OptionsContext.Provider>
  );
});

ListboxRoot.displayName = 'Listbox.Root';

//
// Item
//

type ListboxItemProps = Omit<NextItemProps, 'item'> & {
  /** The option's `value`; the option itself comes from Root's `items`. */
  id: string;
};

/** A Listbox row addressed by id: the option's default row, or the parts given as children. */
const ListboxItem: ForwardRefExoticComponent<ListboxItemProps & RefAttributes<HTMLDivElement>> = forwardRef<
  HTMLDivElement,
  ListboxItemProps
>(({ id, ...props }, forwardedRef) => {
  const options = useContext(OptionsContext);
  const item = options.get(id);
  if (!item) {
    return null;
  }
  return <UiListbox.Item {...props} item={item} ref={forwardedRef} />;
});

ListboxItem.displayName = 'Listbox.Item';

/**
 * Selectable or plain list on Next parts, with Listbox's part names. Wrap `Content` in a `Viewport` for a list that
 * scrolls itself; leave it bare inside a host that scrolls (such as a ScrollArea composed in `Panel.Body`). The
 * current `ItemContent` becomes a row composed from `ItemIcon`, `ItemText`,
 * `ItemDescription` and trailing controls. Annotated so the declaration names Next's parts through `Next` rather than
 * react-ui's modules.
 */
export const Listbox: {
  Root: typeof ListboxRoot;
  Label: typeof UiListbox.Label;
  Viewport: typeof UiListbox.Viewport;
  Content: typeof UiListbox.Content;
  Empty: typeof UiListbox.Empty;
  Item: typeof ListboxItem;
  ItemIcon: typeof UiListbox.ItemIcon;
  ItemText: typeof UiListbox.ItemText;
  ItemDescription: typeof UiListbox.ItemDescription;
  ItemIndicator: typeof UiListbox.ItemIndicator;
  ItemGroup: typeof UiListbox.ItemGroup;
  ItemGroupLabel: typeof UiListbox.ItemGroupLabel;
} = {
  Root: ListboxRoot,
  Label: UiListbox.Label,
  Viewport: UiListbox.Viewport,
  Content: UiListbox.Content,
  Empty: UiListbox.Empty,
  Item: ListboxItem,
  ItemIcon: UiListbox.ItemIcon,
  ItemText: UiListbox.ItemText,
  ItemDescription: UiListbox.ItemDescription,
  ItemIndicator: UiListbox.ItemIndicator,
  ItemGroup: UiListbox.ItemGroup,
  ItemGroupLabel: UiListbox.ItemGroupLabel,
};

export type { ListboxItemProps, ListboxRootProps };
