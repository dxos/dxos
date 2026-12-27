//
// Copyright 2026 DXOS.org
//

import React, {
  type CSSProperties,
  Fragment,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  cloneElement,
  isValidElement,
  useCallback,
  useMemo,
  useState,
} from 'react';

import { keySymbols } from '@dxos/react-focus';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Menu from '@dxos/react-ui/Menu';
import * as Theme from '@dxos/react-ui/Theme';
import * as VirtualAnchor from '@dxos/react-ui/VirtualAnchor';
import { type MenuItemChrome } from '@dxos/ui-types';
import { resolveKeyBinding } from '@dxos/util';

import { translationKey } from '#translations';

import { TOOLBAR_OVERFLOW_ID } from '../builder.ts';
import { useMenuActions, useMenuItems } from '../hooks/index.ts';
import {
  type MenuAction,
  type MenuActions,
  type MenuGroupContext,
  type MenuItem,
  type MenuItemGroup,
  isMenuGroup,
  isSeparator,
} from '../types.ts';
import { executeMenuAction } from '../util.ts';

//
// Items (private): the graph's items as `Menu` parts.
//

const isMultiSelect = (group?: MenuGroupContext): boolean => group?.properties?.selectCardinality === 'multiple';

/** An action that declares `checked` is a select-group member (radio, or checkbox in a multi-select group). */
const isCheckable = (item: MenuItem): item is MenuAction =>
  !isSeparator(item) && !isMenuGroup(item) && typeof item.properties?.checked === 'boolean';

/** The row data Next's item parts render: the localized label and the platform's shortcut glyphs. */
const useItemData = (
  id: string,
  properties: Pick<MenuItemChrome, 'label' | 'icon' | 'disabled' | 'keyBinding'>,
): Menu.Option => {
  const { t } = Hooks.useTranslation(translationKey);
  const shortcut = resolveKeyBinding(properties.keyBinding);
  return {
    value: id,
    label: Theme.toLocalizedString(properties.label, t),
    icon: properties.icon,
    shortcut: shortcut ? keySymbols(shortcut).join('') : undefined,
    disabled: properties.disabled,
  };
};

/** Runs the action on click, which zag also dispatches for Enter, so keyboard and pointer share one path. */
const useInvoke = (menu: MenuActions, action: MenuAction, group?: MenuGroupContext) => {
  const { onAction, caller } = menu;
  return useCallback(
    (event: MouseEvent) => {
      if (action.properties?.disabled) {
        return;
      }
      event.stopPropagation();
      const params = { parent: group, caller, modifiers: { shift: event.shiftKey } };
      if (onAction) {
        onAction(action, params);
      } else {
        void executeMenuAction(action, params);
      }
    },
    [action, group, caller, onAction],
  );
};

type ActionItemProps = {
  menu: MenuActions;
  action: MenuAction;
  group?: MenuGroupContext;
};

const ItemIcon = ({ menu, action }: { menu: MenuActions; action: MenuAction | MenuItemGroup<MenuItemChrome> }) =>
  action.properties?.icon ? (
    <Menu.ItemIcon spin={action.properties.spin} size={menu.iconSize} classNames={action.properties.iconClassNames} />
  ) : null;

/** A row's indent within a menu listing a tree, added to the row's own inset. */
const indentStyle = ({ indent }: MenuAction['properties']): CSSProperties | undefined =>
  indent ? { paddingInlineStart: `calc(var(--dx-gap-size) * 1.5 + ${indent}rem)` } : undefined;

const ActionMenuItem = ({ menu, action, group }: ActionItemProps) => {
  const item = useItemData(action.id, action.properties);
  const handleClick = useInvoke(menu, action, group);
  return (
    <Menu.Item
      item={item}
      style={indentStyle(action.properties)}
      onClick={handleClick}
      // Picking several values from a multi-select group should not close the menu after the first.
      closeOnSelect={!isMultiSelect(group)}
      {...(action.properties?.testId && { 'data-testid': action.properties.testId })}
    >
      <ItemIcon menu={menu} action={action} />
      <Menu.ItemText />
      {item.shortcut && <Menu.ItemShortcut />}
    </Menu.Item>
  );
};

const ActionCheckboxItem = ({ menu, action, group }: ActionItemProps) => {
  const item = useItemData(action.id, action.properties);
  const handleClick = useInvoke(menu, action, group);
  return (
    <Menu.CheckboxItem
      item={item}
      style={indentStyle(action.properties)}
      // The graph owns the state: the action flips it and the item re-renders from `checked`.
      checked={!!action.properties.checked}
      onClick={handleClick}
      closeOnSelect={false}
      {...(action.properties?.testId && { 'data-testid': action.properties.testId })}
    >
      <ItemIcon menu={menu} action={action} />
      <Menu.ItemText />
      <Menu.ItemIndicator />
    </Menu.CheckboxItem>
  );
};

const ActionRadioItem = ({ menu, action, group }: ActionItemProps) => {
  const item = useItemData(action.id, action.properties);
  const handleClick = useInvoke(menu, action, group);
  return (
    <Menu.RadioItem
      item={item}
      style={indentStyle(action.properties)}
      onClick={handleClick}
      {...(action.properties?.testId && { 'data-testid': action.properties.testId })}
    >
      {/* Composed rather than the default row, so the icon takes the action's classes (a priority's hue). */}
      <ItemIcon menu={menu} action={action} />
      <Menu.ItemText />
      <Menu.ItemIndicator />
    </Menu.RadioItem>
  );
};

/** A group inside a menu is a submenu; its items resolve when it opens. */
const ActionSubMenu = ({ menu, group }: { menu: MenuActions; group: MenuItemGroup<MenuItemChrome> }) => {
  const item = useItemData(group.id, group.properties);
  return (
    <Menu.Sub>
      <Menu.TriggerItem
        item={item}
        disabled={group.properties.disabled}
        {...(group.properties.testId && { 'data-testid': group.properties.testId })}
      >
        <ItemIcon menu={menu} action={group} />
        <Menu.ItemText />
        <Icon.Icon icon='ph--caret-right--regular' />
      </Menu.TriggerItem>
      <Menu.Content>
        <ActionMenuItems menu={menu} group={group} />
      </Menu.Content>
    </Menu.Sub>
  );
};

/** A toolbar's named group may be declared for others to extend and left empty; a menu then omits it. */
const NamedGroupSubMenu = ({ menu, group }: { menu: MenuActions; group: MenuItemGroup<MenuItemChrome> }) => {
  const items = useMenuItems(menu, group);
  return items?.some(isMenuRow) ? <ActionSubMenu menu={menu} group={group} /> : null;
};

/**
 * Whether an item renders as a menu row: a label belongs to a toolbar row (a menu has its own title), and a menu cannot
 * host a control its contributor renders itself.
 */
const isMenuRow = (item: MenuItem): boolean =>
  isMenuGroup(item) ||
  (!isSeparator(item) &&
    !item.properties?.hidden &&
    item.properties?.variant !== 'text' &&
    item.properties?.variant !== 'custom');

/** A toggle group is a set of options, which a menu lists in place, ruled off from its neighbours. */
const isOptionSet = (item: MenuItem): boolean => isMenuGroup(item) && item.properties.variant === 'toggleGroup';

type Segment = { kind: 'item'; item: MenuItem } | { kind: 'radio'; id: string; actions: MenuAction[] };

/**
 * Runs of checkable items in a single-select group become one radio group (Ark's radio items need one), whose value is
 * the member marked `checked`; a `toggle` is pressed on its own (a toolbar's, collapsed into ⋮), so it stays a checkbox.
 */
const segment = (items: MenuItem[], multiple: boolean): Segment[] =>
  items.reduce<Segment[]>((segments, item) => {
    const last = segments.at(-1);
    if (multiple || !isCheckable(item) || item.properties.variant === 'toggle') {
      segments.push({ kind: 'item', item });
    } else if (last?.kind === 'radio') {
      last.actions.push(item);
    } else {
      segments.push({ kind: 'radio', id: item.id, actions: [item] });
    }
    return segments;
  }, []);

const isOptionSetSegment = (segment: Segment): boolean => segment.kind === 'item' && isOptionSet(segment.item);

const ActionMenuEntry = ({ menu, item, group }: { menu: MenuActions; item: MenuItem; group?: MenuGroupContext }) => {
  if (isSeparator(item)) {
    return <Menu.Separator />;
  }
  if (isMenuGroup(item)) {
    // A toolbar's overflow items are already "more" in a menu, so they follow the other items rather than nest.
    if (item.id === TOOLBAR_OVERFLOW_ID) {
      return <OverflowSection menu={menu} group={item} />;
    }
    if (isOptionSet(item)) {
      return <ActionMenuItems menu={menu} group={item} />;
    }
    // A graph group's properties are an open record, validated by the plugin that contributed them.
    return item.properties.variant ? (
      <ActionSubMenu menu={menu} group={item as MenuItemGroup<MenuItemChrome>} />
    ) : (
      <NamedGroupSubMenu menu={menu} group={item as MenuItemGroup<MenuItemChrome>} />
    );
  }
  const action = item as MenuAction;
  if (!isMenuRow(action)) {
    return null;
  }
  return isCheckable(action) ? (
    <ActionCheckboxItem menu={menu} action={action} group={group} />
  ) : (
    <ActionMenuItem menu={menu} action={action} group={group} />
  );
};

const OverflowSection = ({ menu, group }: { menu: MenuActions; group: MenuItemGroup }) => {
  const items = useMenuItems(menu, group);
  if (!items?.some(isMenuRow)) {
    return null;
  }
  return (
    <>
      <Menu.Separator />
      <ActionMenuItems menu={menu} group={group} />
    </>
  );
};

const ActionMenuItems = ({
  menu,
  group,
  actions,
}: {
  menu: MenuActions;
  group?: MenuGroupContext;
  actions?: MenuItem[];
}) => {
  const items = useMenuItems(menu, group, actions);
  const segments = useMemo(() => segment(items ?? [], isMultiSelect(group)), [items, group]);
  return (
    <>
      {segments.map((entry, index) =>
        entry.kind === 'radio' ? (
          <Menu.RadioItemGroup
            key={entry.id}
            value={entry.actions.find((action) => action.properties.checked)?.id ?? ''}
          >
            {entry.actions
              .filter((action) => !action.properties.hidden)
              .map((action) => (
                <ActionRadioItem key={action.id} menu={menu} action={action} group={group} />
              ))}
          </Menu.RadioItemGroup>
        ) : (
          <Fragment key={entry.item.id}>
            {index > 0 && (isOptionSet(entry.item) || isOptionSetSegment(segments[index - 1])) && <Menu.Separator />}
            <ActionMenuEntry menu={menu} item={entry.item} group={group} />
          </Fragment>
        ),
      )}
    </>
  );
};

//
// ActionMenu
//

export type ActionMenuProps = Partial<MenuActions> & {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The group whose items the menu shows; the root's when omitted. */
  group?: MenuGroupContext;
  /**
   * Explicit items in place of the group's own; contributions still apply. A thunk is called once the menu exists, so
   * a deferred menu does not build its items until it is opened.
   */
  actions?: MenuItem[] | (() => MenuItem[]);
  /**
   * Builds the menu on the trigger's first click rather than with the trigger, since each menu carries a state machine
   * and a list renders one per row. Ignored for a controlled or virtually-anchored menu, which may be opened from
   * anywhere and so cannot wait for its own trigger.
   */
  deferUntilOpen?: boolean;
  /** Anchors the content at an element that is not the trigger (open it under control); the child is then optional. */
  virtualRef?: RefObject<Element | null>;
  /** The part of the trigger the menu opens at and points to, for a trigger larger than what is drawn of it. */
  getAnchorRect?: () => DOMRect | null;
  disabled?: boolean;
  /** Specify a container element to portal the content into. */
  container?: HTMLElement | null;
  /** The trigger. */
  children?: ReactNode;
};

/**
 * A whole `Menu.Root` driven from a `MenuActions`: the child is the trigger (`asChild`), the items come from the
 * graph; groups become `Sub` menus, `checked` members radio or checkbox items. Without a `MenuActions` it is a menu of
 * the explicit `actions` alone.
 */
export const ActionMenu = (props: ActionMenuProps) => {
  const { virtualRef, open, defaultOpen, onOpenChange, deferUntilOpen, children } = props;
  const [built, setBuilt] = useState(false);
  // Only a menu that owns its open state and renders its own trigger can wait for a click.
  const deferred = !!deferUntilOpen && !virtualRef && open === undefined && defaultOpen === undefined;
  const trigger = isValidElement<{
    'onClick'?: (event: MouseEvent) => void;
    'aria-haspopup'?: 'menu';
    'aria-expanded'?: boolean;
  }>(children)
    ? children
    : undefined;

  const handleTriggerClick = useCallback(
    (event: MouseEvent) => {
      trigger?.props.onClick?.(event);
      setBuilt(true);
      onOpenChange?.(true);
    },
    [trigger, onOpenChange],
  );

  // Returned before the menu's hooks run, not just before its JSX: the menu's action graph and state machine are what
  // a list of rows cannot afford per row, and a deferred menu builds neither until its trigger is first clicked.
  if (deferred && !built && trigger) {
    return cloneElement(trigger, {
      'onClick': handleTriggerClick,
      // The trigger announces itself as a menu button before the `Menu.Trigger` that would say so exists.
      'aria-haspopup': 'menu',
      'aria-expanded': false,
    });
  }

  return <ActionMenuRoot {...props} deferred={deferred} />;
};

const ActionMenuRoot = ({
  items,
  contributions,
  onAction,
  caller,
  iconSize,
  group,
  actions,
  virtualRef,
  getAnchorRect,
  disabled,
  container,
  open,
  defaultOpen,
  onOpenChange,
  deferred,
  children,
}: ActionMenuProps & { deferred: boolean }) => {
  // Called unconditionally (hooks), used only when no source was spread in.
  const standalone = useMenuActions();
  const menu = useMemo<MenuActions>(
    () => ({
      items: items ?? standalone.items,
      contributions: contributions ?? standalone.contributions,
      onAction,
      caller,
      iconSize,
    }),
    [items, contributions, onAction, caller, iconSize, standalone],
  );

  // Next's Content portals into a ref.
  const containerRef = useMemo(() => (container ? { current: container } : undefined), [container]);

  const virtualAnchor = VirtualAnchor.useVirtualAnchor(virtualRef);
  const positioning = virtualAnchor ?? (getAnchorRect && { getAnchorRect });

  return (
    <Menu.Root
      // A deferred menu mounts on its first click, so it mounts open and owns its state from then on: a controlled
      // close always refocuses the trigger, which would pull focus back from whatever an outside click focused.
      open={deferred ? undefined : open}
      defaultOpen={deferred ? true : defaultOpen}
      onOpenChange={({ open }) => onOpenChange?.(open)}
      positioning={positioning}
    >
      {children && (
        <Menu.Trigger asChild disabled={disabled}>
          {children}
        </Menu.Trigger>
      )}
      {/* A menu opened at a point (a right-click) has no trigger for an arrow to point at. */}
      <Menu.Content container={containerRef} arrow={virtualRef ? false : undefined}>
        <ActionMenuItems menu={menu} group={group} actions={typeof actions === 'function' ? actions() : actions} />
      </Menu.Content>
    </Menu.Root>
  );
};

ActionMenu.displayName = 'ActionMenu';
