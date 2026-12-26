//
// Copyright 2025 DXOS.org
//

import { type EditorView } from '@codemirror/view';
import React, {
  Fragment,
  type KeyboardEvent,
  type PropsWithChildren,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { addEventListener } from '@dxos/async';
import { invariant } from '@dxos/invariant';
import { keySymbols } from '@dxos/react-focus';
import { useControllableState } from '@dxos/react-hooks';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import * as Popover from '@dxos/react-ui/Popover';
import * as Theme from '@dxos/react-ui/Theme';
import * as Typography from '@dxos/react-ui/Typography';
import * as VirtualAnchor from '@dxos/react-ui/VirtualAnchor';
import { DX_ANCHOR_ACTIVATE, type DxAnchorActivate } from '@dxos/ui-types';
import { resolveKeyBinding } from '@dxos/util';

import { translationKey } from '#translations';

import { type EditorMenuGroup, type EditorMenuItem, getMenuItem } from './menu.ts';

export type EditorMenuProviderProps = PropsWithChildren<{
  // Provided as a getter (not a value prop) so the live `EditorView` is never carried in a React prop that
  // the dev render-logger would walk into a cross-origin frame. See `controller.ts` for the full rationale.
  getView?: () => EditorView | null;
  groups?: EditorMenuGroup[];
  currentItem?: string;
  open?: boolean;
  defaultOpen?: boolean;
  numItems?: number;
  /** Render the menu as a combobox: the popover owns the query input and takes focus from the editor. */
  search?: boolean;
  query?: string;
  searchPlaceholder?: string;
  onOpenChange?: (event: { view: EditorView; open: boolean; trigger?: string }) => void;
  onActivate?: (event: { view: EditorView; trigger?: string }) => void;
  onSelect?: (event: { view: EditorView; item: EditorMenuItem }) => void;
  onCancel?: (event: { view: EditorView }) => void;
  onQueryChange?: (query: string) => void;
  onNavigate?: (direction: 'up' | 'down') => void;
  /** The pointer moved onto an item; a caller that tracks `currentItem` makes it current, so Enter picks it. */
  onHighlight?: (item: EditorMenuItem) => void;
}>;

/**
 * Implements the Popover and listens for the `dx-anchor-activate` event from the `popover` extension's decoration.
 * NOTE: We don't use Menu because the command menu needs to manage focus explicitly.
 * I.e., focus must remain in the editor while displaying the menu (for type-ahead).
 */
export const EditorMenuProvider = ({
  children,
  getView,
  groups,
  currentItem,
  open: openProp,
  defaultOpen,
  numItems = 8,
  search,
  query = '',
  searchPlaceholder,
  onOpenChange,
  onActivate,
  onSelect,
  onCancel,
  onQueryChange,
  onNavigate,
  onHighlight,
}: EditorMenuProviderProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  // Hold the latest `getView` so callbacks/effects always read the current view without re-subscribing.
  const getViewRef = Hooks.useDynamicRef(getView);
  const [open, setOpen] = useControllableState({
    prop: openProp,
    defaultProp: defaultOpen,
    onChange: (open) => {
      const view = getViewRef.current?.();
      invariant(view);
      onOpenChange?.({ view, open });
    },
  });

  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!root) {
      return;
    }

    // Listen for trigger.
    return addEventListener(
      root,
      DX_ANCHOR_ACTIVATE as any,
      (event: DxAnchorActivate) => {
        const { trigger, eid } = event;
        if (!eid) {
          triggerRef.current = trigger as HTMLButtonElement;
          if (onActivate) {
            const view = getViewRef.current?.();
            if (view) {
              onActivate({ view, trigger: trigger.getAttribute('data-trigger') ?? undefined });
            }
          } else {
            requestAnimationFrame(() => setOpen(true));
          }
        }
      },
      {
        capture: true,
        passive: false,
      },
    );
  }, [root, onActivate]);

  const handleSelect = useCallback<NonNullable<MenuProps['onSelect']>>(
    (item) => {
      const view = getViewRef.current?.();
      invariant(view);
      onSelect?.({ view, item });
      // Close the popover after acting (e.g. Delete) and return focus to the editor; otherwise the menu
      // lingers open over the now-changed document.
      setOpen(false);
      view.focus();
    },
    [getViewRef, onSelect, setOpen],
  );

  // For a caller that tracks no current item, which is a menu driven by the pointer alone.
  const [hoveredItem, setHoveredItem] = useState<string>();
  useEffect(() => {
    if (!open) {
      setHoveredItem(undefined);
    }
  }, [open]);

  const menuGroups = groups?.filter((group) => group.items.length > 0) ?? [];

  // Handing off from the slash menu refocuses the editor and reopens the popover a frame later, so
  // neither `autoFocus` nor `onOpenAutoFocus` lands on the input. Claim focus a frame after the
  // modal-state dispatch `handleOpenChange` schedules, which otherwise hands focus back to CodeMirror.
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!search || !open) {
      return;
    }

    let inner: number;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => searchInputRef.current?.focus());
    });

    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [search, open]);

  const handleSearchKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      switch (event.key) {
        case 'ArrowUp':
        case 'ArrowDown': {
          event.preventDefault();
          onNavigate?.(event.key === 'ArrowUp' ? 'up' : 'down');
          break;
        }

        case 'Enter': {
          const item = getMenuItem(menuGroups, currentItem);
          if (item) {
            event.preventDefault();
            handleSelect(item);
          }
          break;
        }
      }
    },
    [menuGroups, currentItem, handleSelect, onNavigate],
  );

  return (
    <Popover.Root
      open={open}
      onOpenChange={({ open }) => setOpen(open)}
      positioning={{ ...VirtualAnchor.virtualAnchor(triggerRef), placement: 'bottom-start' }}
      // In search mode the query is typed into the popover's own input, so it must take focus.
      autoFocus={!!search}
      // Focus stays in the editor; the menu machine still routes Escape here.
      onEscapeKeyDown={() => {
        const currentView = getViewRef.current?.();
        if (currentView) {
          onCancel?.({ view: currentView });
        }
      }}
    >
      {/* Menu. */}
      <Popover.Content
        // The popover does not grow with its rows, and its own minimum cuts off a label beside a shortcut.
        classNames={!search && !menuGroups.length ? 'hidden' : 'min-w-56'}
        style={{
          // `numItems` means "items visible", so the cap also holds the labels and separators above the last of them
          // and the search input, which shares the box above the content's gap.
          maxBlockSize: menuBlockSize(menuGroups, numItems, !!search),
        }}
      >
        {search && (
          // Inset like the list's rows; the content's gap separates it from the list.
          <Field.Root classNames='shrink-0 px-(--dx-gap-size) pt-(--dx-gap-size)'>
            <Input.Root
              ref={searchInputRef}
              variant='subdued'
              value={query}
              placeholder={searchPlaceholder}
              // Placeholder text is not a persistent accessible name, and it is optional — fall
              // back to the generic label so the input is never anonymous.
              aria-label={searchPlaceholder ?? t('search.label')}
              onChange={(event) => onQueryChange?.(event.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
          </Field.Root>
        )}
        <Popover.Body>
          <Menu
            groups={menuGroups}
            currentItem={currentItem ?? hoveredItem}
            search={search}
            onSelect={handleSelect}
            onHighlight={onHighlight ?? ((item) => setHoveredItem(item.id))}
          />
        </Popover.Body>
      </Popover.Content>

      {/* Content */}
      <div className='contents' ref={setRoot}>
        {children}
      </div>
    </Popover.Root>
  );
};

/**
 * The height that shows `numItems` items: items and group labels are each a block tall, a separator is a 1px rule
 * between control insets, and the list sits in a gap-size inset.
 */
const menuBlockSize = (groups: EditorMenuGroup[], numItems: number, search: boolean): string => {
  let items = 0;
  let labels = 0;
  let separators = 0;
  for (const [index, group] of groups.entries()) {
    if (items >= numItems) {
      break;
    }
    separators += index > 0 ? 1 : 0;
    labels += group.label ? 1 : 0;
    items += Math.min(group.items.length, numItems - items);
  }

  const blocks = numItems + labels + (search ? 1 : 0);
  return `calc(var(--dx-block-size) * ${blocks} + ${separators} * (1px + 2 * var(--dx-control-inset)) + ${search ? 3 : 2} * var(--dx-gap-size))`;
};

//
// Menu
//

type MenuProps = {
  groups: EditorMenuGroup[];
  /** A search input sits above the list, separated by the content's gap. */
  search?: boolean;
} & Pick<MenuGroupProps, 'currentItem' | 'onSelect' | 'onHighlight'>;

const Menu = ({ groups, currentItem, search, onSelect, onHighlight }: MenuProps) => {
  return (
    // The popover body's gutter insets only the sides; the same inset above and below keeps the rows equally framed.
    <ul className={search ? 'pb-(--dx-gap-size)' : 'py-(--dx-gap-size)'}>
      {groups.map((group, index) => (
        <Fragment key={group.id}>
          <MenuGroup group={group} currentItem={currentItem} onSelect={onSelect} onHighlight={onHighlight} />
          {index < groups.length - 1 && <Layout.Separator />}
        </Fragment>
      ))}
    </ul>
  );
};

//
// Menu Group
//

type MenuGroupProps = {
  group: EditorMenuGroup;
  currentItem?: string;
} & Pick<MenuItemProps, 'onSelect' | 'onHighlight'>;

const MenuGroup = ({ group, currentItem, onSelect, onHighlight }: MenuGroupProps) => {
  const { t } = Hooks.useTranslation();

  return (
    <>
      {group.label && (
        <Typography.Text tone='muted' classNames='px-2'>
          {Theme.toLocalizedString(group.label, t)}
        </Typography.Text>
      )}

      {group.items.map((item) => (
        <MenuItem
          key={item.id}
          item={item}
          current={currentItem === item.id}
          onSelect={onSelect}
          onHighlight={onHighlight}
        />
      ))}
    </>
  );
};

//
// Menu Item
//

type MenuItemProps = {
  item: EditorMenuItem;
  current: boolean;
  onSelect?: (item: EditorMenuItem) => void;
  onHighlight?: (item: EditorMenuItem) => void;
};

const MenuItem = ({ item, current, onSelect, onHighlight }: MenuItemProps) => {
  const { t } = Hooks.useTranslation();

  const listRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // A row under the pointer stays where it is, else each scroll would bring the next one under it.
    if (current && listRef.current && !listRef.current.matches(':hover')) {
      // Instant, not smooth: held arrow keys retarget faster than a smooth scroll can settle, and each
      // new animation supersedes the last, so the list stalls then jumps.
      listRef.current.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    }
  }, [current]);

  const handleSelect = useCallback(() => onSelect?.(item), [item, onSelect]);
  const shortcut = resolveKeyBinding(item.keyBinding);

  return (
    // Menu row metrics without a Menu machine: the popover keeps focus in the editor, so `current` is the highlight.
    // The list's inset scrolls with it, so the scroll margin keeps that inset around a row scrolled into view.
    <li
      ref={listRef}
      className='dx-menu-item scroll-my-(--dx-gap-size)'
      data-highlighted={current ? '' : undefined}
      onClick={handleSelect}
      // Not on enter, which also fires when the list scrolls under a pointer at rest.
      onPointerMove={current ? undefined : () => onHighlight?.(item)}
    >
      {item.icon && <Icon.Icon icon={item.icon} hue={item.iconHue} />}
      <span className='dx-menu-item-text'>{Theme.toLocalizedString(item.label, t)}</span>
      {shortcut && (
        <kbd aria-hidden className='dx-menu-shortcut'>
          {keySymbols(shortcut).join('')}
        </kbd>
      )}
    </li>
  );
};
