//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import React, {
  type ButtonHTMLAttributes,
  type ForwardedRef,
  Fragment,
  type RefObject,
  forwardRef,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useAttention } from '@dxos/react-ui-attention';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Theme from '@dxos/react-ui/Theme';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import * as Util from '@dxos/react-ui/Util';
import {
  type ClassNameValue,
  type DropdownMenuItemGroupProperties,
  type ToggleGroupMenuItemGroupProperties,
  TOOLBAR_HOLDS_ATTRIBUTE,
  TOOLBAR_OVERFLOW_TESTID,
  type ToolbarPlacement,
  type ToolbarZone,
} from '@dxos/ui-types';

import { translationKey } from '#translations';

import { TOOLBAR_OVERFLOW_ID, defaultOverflowGroup } from '../builder.ts';
import { type ActionGraphProps, useMenuActions, useMenuItems } from '../hooks/index.ts';
import {
  type MenuAction,
  type MenuActions,
  type MenuItem,
  type MenuItemGroup,
  type MenuItemsAccessor,
  type MenuSeparator,
  MenuSeparatorType,
  isMenuGroup,
  isSeparator,
} from '../types.ts';
import { executeMenuAction } from '../util.ts';
import { actionLabel } from './action-label.ts';
import { ActionLabel } from './ActionLabel.tsx';
import { ActionMenu } from './ActionMenu.tsx';

//
// Items (private): the graph's root items as `Toolbar` parts.
//

type ItemProps<T> = { menu: MenuActions } & T;

type ActionButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label' | 'title'> & {
  action: MenuAction | MenuItemGroup<DropdownMenuItemGroupProperties>;
  variant: Button.Variant;
  iconSize?: Util.Size;
  caretDown?: boolean;
  classNames?: ClassNameValue;
  testId?: string;
  /** Shows the icon alone, as the toolbar does for a labelled action it has collapsed. */
  compact?: boolean;
};

/**
 * An action as a Next Button: icon-only with its label (and shortcut) in a tooltip, or text with a trailing shortcut.
 * Forwards its ref and remaining props, since a `Menu.Trigger asChild` merges the trigger's onto it.
 */
const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps>(
  ({ action, classNames, testId, compact, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const { icon, iconOnly = true, spin } = action.properties;
    const common = {
      ...props,
      spin,
      classNames,
      ...(testId && { 'data-testid': testId }),
      ref: forwardedRef,
    };
    return icon && (iconOnly || compact) ? (
      <Button.Root {...common} icon={icon} label={actionLabel(action, t)} iconOnly />
    ) : (
      <Button.Root {...common} icon={icon}>
        <ActionLabel action={action} />
      </Button.Root>
    );
  },
);

const ActionToolbarItem = ({ menu, action, compact }: ItemProps<{ action: MenuAction; compact?: boolean }>) => {
  const { onAction, caller, iconSize } = menu;
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const { disabled, testId, hidden, classNames } = action.properties;

  // One invocation at a time: the button is disabled until the last one settles.
  const handleClick = useCallback(() => {
    if (pendingRef.current) {
      return;
    }
    pendingRef.current = true;
    setPending(true);
    const done = () => {
      pendingRef.current = false;
      setPending(false);
    };
    if (onAction) {
      Promise.resolve(onAction(action, { caller })).then(done, done);
    } else {
      executeMenuAction(action, { caller }).then(done, done);
    }
  }, [action, caller, onAction]);

  if (hidden) {
    return null;
  }

  return (
    <ActionButton
      action={action}
      variant={action.properties.variant === 'primary' ? 'primary' : 'ghost'}
      disabled={disabled || pending}
      iconSize={iconSize}
      classNames={classNames}
      onClick={handleClick}
      testId={testId}
      compact={compact}
    />
  );
};

/** A `toggle` action is a pressed button whose state is the action's `checked`. */
const ToggleToolbarItem = ({ menu, action, compact }: ItemProps<{ action: MenuAction; compact?: boolean }>) => {
  const { onAction, caller, iconSize } = menu;
  const { t } = Hooks.useTranslation(translationKey);
  const { icon, iconOnly = true, disabled, testId, hidden, checked, classNames, spin } = action.properties;

  const handlePressedChange = useCallback(() => {
    if (onAction) {
      onAction(action, { caller });
    } else {
      void executeMenuAction(action, { caller });
    }
  }, [action, caller, onAction]);

  if (hidden) {
    return null;
  }

  const common = {
    variant: 'ghost' as const,
    pressed: !!checked,
    disabled,
    spin,
    iconSize: iconSize,
    classNames,
    onPressedChange: handlePressedChange,
    ...(testId && { 'data-testid': testId }),
  };

  return icon && (iconOnly || compact) ? (
    <Button.Toggle {...common} icon={icon} label={actionLabel(action, t)} iconOnly />
  ) : (
    <Button.Toggle {...common} icon={icon}>
      <ActionLabel action={action} />
    </Button.Toggle>
  );
};

const SwitchToolbarItem = ({ menu, action }: ItemProps<{ action: MenuAction }>) => {
  const { onAction, caller } = menu;
  const { t } = Hooks.useTranslation(translationKey);
  const { label, iconOnly, disabled, testId, hidden, checked } = action.properties;
  const labelStr = Theme.toLocalizedString(label, t);

  const handleCheckedChange = useCallback(() => {
    if (onAction) {
      onAction(action, { caller });
    } else {
      void executeMenuAction(action, { caller });
    }
  }, [action, caller, onAction]);

  if (hidden) {
    return null;
  }

  const control = (
    <Input.Switch
      checked={checked}
      disabled={disabled}
      onCheckedChange={handleCheckedChange}
      {...(iconOnly ? { 'aria-label': labelStr } : { label: labelStr })}
      {...(testId && { 'data-testid': testId })}
    />
  );

  return iconOnly ? (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{control}</Tooltip.Trigger>
      <Tooltip.Content>{labelStr}</Tooltip.Content>
    </Tooltip.Root>
  ) : (
    control
  );
};

const DropdownToolbarItem = ({
  menu,
  group,
  holds,
}: ItemProps<{ group: MenuItemGroup<DropdownMenuItemGroupProperties>; holds?: string }>) => {
  const items = useMenuItems(menu, group);
  const { disabled, testId, applyActive, caretDown = true } = group.properties;
  const activeItem = items?.find((item) => !!(item as MenuAction).properties.checked) as MenuAction | undefined;

  // With `applyActive` the trigger shows the active child's icon, accent and label in place of the group's.
  const display = useMemo<MenuItemGroup<DropdownMenuItemGroupProperties>>(() => {
    if (!applyActive || !activeItem) {
      return group;
    }
    const { icon, iconClassNames, spin, label, keyBinding } = activeItem.properties;
    return {
      ...group,
      properties: {
        ...group.properties,
        icon: icon || group.properties.icon,
        iconClassNames: iconClassNames || group.properties.iconClassNames,
        spin: spin || group.properties.spin,
        label,
        keyBinding,
      },
    };
  }, [group, applyActive, activeItem]);

  const trigger = (
    <ActionButton
      action={display}
      variant='ghost'
      disabled={disabled}
      iconSize={menu.iconSize}
      caretDown={caretDown && !disabled}
      testId={testId}
      {...(holds && { [TOOLBAR_HOLDS_ATTRIBUTE]: holds })}
    />
  );

  // No menu behind a disabled trigger, since `disabled` alone does not gate the machine's open handler.
  if (disabled) {
    return trigger;
  }

  return (
    <ActionMenu {...menu} group={group} actions={items}>
      {trigger}
    </ActionMenu>
  );
};

const ToggleGroupItem = ({
  menu,
  group,
  action,
}: ItemProps<{ group: MenuItemGroup<ToggleGroupMenuItemGroupProperties>; action: MenuAction }>) => {
  const { onAction, caller, iconSize } = menu;
  const { t } = Hooks.useTranslation(translationKey);
  const { icon, iconOnly = true, disabled, testId, hidden, classNames, spin } = action.properties;

  const handleClick = useCallback(() => {
    if (onAction) {
      onAction(action, { parent: group, caller });
    } else {
      void executeMenuAction(action, { parent: group, caller });
    }
  }, [action, group, caller, onAction]);

  if (hidden) {
    return null;
  }

  const common = {
    value: action.id,
    disabled,
    variant: 'ghost' as const,
    spin,
    iconSize: iconSize,
    classNames,
    onClick: handleClick,
    ...(testId && { 'data-testid': testId }),
  };

  return icon && iconOnly ? (
    <ToggleGroup.Item {...common} icon={icon} label={actionLabel(action, t)} iconOnly />
  ) : (
    <ToggleGroup.Item {...common} icon={icon}>
      <ActionLabel action={action} />
    </ToggleGroup.Item>
  );
};

const ToggleGroupToolbarItem = ({
  menu,
  group,
}: ItemProps<{ group: MenuItemGroup<ToggleGroupMenuItemGroupProperties> }>) => {
  const { t } = Hooks.useTranslation(translationKey);
  const items = useMenuItems(menu, group);
  const label = Theme.toLocalizedString(group.properties.label, t);

  // Only actions render as toggle group items.
  const children = items
    ?.filter((item) => !isSeparator(item) && !isMenuGroup(item))
    .map((item) => <ToggleGroupItem key={item.id} menu={menu} group={group} action={item as MenuAction} />);

  // The group is controlled by the graph: an item's action updates `value`, which flows back in.
  return group.properties.selectCardinality === 'multiple' ? (
    <Toolbar.ToggleGroup type='multiple' value={group.properties.value} aria-label={label}>
      {children}
    </Toolbar.ToggleGroup>
  ) : (
    <Toolbar.ToggleGroup type='single' value={group.properties.value} aria-label={label}>
      {children}
    </Toolbar.ToggleGroup>
  );
};

const TextToolbarItem = ({ action }: { action: MenuAction }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { label, hidden, testId, classNames } = action.properties;
  if (hidden) {
    return null;
  }
  return (
    <Toolbar.Text classNames={classNames} {...(testId && { 'data-testid': testId })}>
      {Theme.toLocalizedString(label, t)}
    </Toolbar.Text>
  );
};

/**
 * One menu item rendered as its toolbar control (button, toggle, switch, dropdown, toggle group or custom); `collapsed`
 * renders its compact form.
 */
export const MenuToolbarItem = ({
  menu,
  item,
  collapsed = false,
}: ItemProps<{ item: MenuItem; collapsed?: boolean }>) => {
  if (isSeparator(item)) {
    return item.properties.variant === 'spacer' ? <Toolbar.Spacer /> : <Toolbar.Gap />;
  }

  if (isMenuGroup(item)) {
    return item.properties.variant === 'dropdownMenu' ? (
      <DropdownToolbarItem menu={menu} group={item as MenuItemGroup<DropdownMenuItemGroupProperties>} />
    ) : (
      <ToggleGroupToolbarItem menu={menu} group={item as MenuItemGroup<ToggleGroupMenuItemGroupProperties>} />
    );
  }

  const action = item as MenuAction;
  switch (action.properties?.variant) {
    case 'switch':
      return <SwitchToolbarItem menu={menu} action={action} />;
    case 'toggle':
      return <ToggleToolbarItem menu={menu} action={action} compact={collapsed} />;
    case 'custom':
      // The contributor owns the rendered element (interactions the action model cannot express).
      return action.properties.render && !action.properties.hidden ? (
        <>{action.properties.render({ collapsed })}</>
      ) : null;
    case 'text':
      return <TextToolbarItem action={action} />;
    default:
      return <ActionToolbarItem menu={menu} action={action} compact={collapsed} />;
  }
};

//
// Layout (private): zones, rows and the overflow menu.
//

const ZONES: readonly ToolbarZone[] = ['start', 'end'];

const placementOf = (item: MenuItem): ToolbarPlacement => (isSeparator(item) ? {} : (item.properties.placement ?? {}));

/** A named group without a render variant: inline in a toolbar, a submenu in a menu. */
const isPlainGroup = (item: MenuItem): item is MenuItemGroup => isMenuGroup(item) && !item.properties.variant;

/** Sorts by `placement.order`, an item without one keeping its insertion index. */
const isShown = (item: MenuItem): boolean => isSeparator(item) || !item.properties.hidden;

const byOrder = (items: readonly MenuItem[]): MenuItem[] =>
  items
    .map((item, index) => ({ item, order: placementOf(item).order ?? index }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);

/**
 * Drops separators left leading, trailing or doubled once items are placed elsewhere: of a run between two items, a spacer
 * stays if there is one, as it lays the row out, else the last.
 */
const trimSeparators = (items: readonly MenuItem[]): MenuItem[] =>
  items.filter((item, index) => {
    if (!isSeparator(item)) {
      return true;
    }
    const before = items.findLastIndex((other, at) => at < index && !isSeparator(other));
    const after = items.findIndex((other, at) => at > index && !isSeparator(other));
    if (before < 0 || after < 0) {
      return false;
    }
    const run = items.slice(before + 1, after);
    const spacer = run.findLastIndex(
      (separator) => isSeparator(separator) && separator.properties.variant === 'spacer',
    );
    return index === before + 1 + (spacer >= 0 ? spacer : run.length - 1);
  });

/** A named group laid out inline, its own and contributed items in order; parted from what precedes it. */
const InlineGroup = ({ menu, group, separated }: ItemProps<{ group: MenuItemGroup; separated: boolean }>) => {
  const items = useMenuItems(menu, group);
  const ordered = useMemo(() => byOrder(items ?? []), [items]);
  if (ordered.length === 0) {
    return null;
  }
  return (
    <>
      {separated && <Toolbar.Gap />}
      {ordered.map((item) => (
        <MenuToolbarItem key={item.id} menu={menu} item={item} />
      ))}
    </>
  );
};

/** A rule in the ⋮ menu where the rows' items it lists change zone or row, or give way to its own. */
const menuBreak = (id: string): MenuSeparator => ({
  id: `toolbar-break-${id}`,
  type: MenuSeparatorType,
  properties: { variant: 'gap' },
  data: undefined as never,
});

/**
 * The ⋮ menu: what collapsed out of the rows, in the rows' order and ruled where they are (named groups as submenus),
 * then the overflow group's own and contributed items.
 */
const OverflowMenu = ({ menu, group, collapsed }: ItemProps<{ group: MenuItemGroup; collapsed: MenuItem[] }>) => {
  const items = useMenuItems(menu, group);
  const actions = useMemo(
    () => trimSeparators([...collapsed, menuBreak('overflow'), ...byOrder(items ?? [])]),
    [collapsed, items],
  );
  return <OverflowMenuTrigger menu={menu} actions={actions} testId={group.properties.testId} />;
};

const OverflowMenuTrigger = ({ menu, actions, testId }: ItemProps<{ actions: MenuItem[]; testId?: string }>) => {
  const { t } = Hooks.useTranslation(translationKey);
  if (actions.length === 0) {
    return null;
  }
  return (
    <ActionMenu {...menu} actions={actions}>
      <Button.Root
        data-testid={testId ?? TOOLBAR_OVERFLOW_TESTID}
        icon='ph--dots-three-vertical--regular'
        iconOnly
        variant='ghost'
        label={t('toolbar-overflow.menu')}
      />
    </ActionMenu>
  );
};

/** The element a row lays out in: the `Toolbar.Root` scroll frame around it, else the row itself. */
const frameOf = (row: HTMLElement): HTMLElement =>
  row.parentElement?.classList.contains('dx-toolbar-scroll') ? row.parentElement : row;

/** A menu cannot show a control the contributor renders itself, or a label, so such items never leave the row. */
const isMenuable = (item: MenuItem): boolean =>
  !isSeparator(item) && item.properties.variant !== 'custom' && item.properties.variant !== 'text';

/**
 * Steps the toolbar takes while a row is too narrow, in order: an item taking its compact form, a group folding in
 * place, or an item moving to ⋮.
 */
type CollapseStep = { kind: 'compact' | 'fold' | 'move'; item: MenuItem };

/** What the collapse has done so far: the items moved into ⋮, the groups folded and the items compacted, by id. */
type Collapsed = { moved: MenuItem[]; folded: ReadonlySet<string>; compacted: ReadonlySet<string> };

/**
 * A ranked item that has a compact form collapses in place to it: a `custom` item renders with `collapsed`, and an
 * action shown with its label and an icon shows the icon alone.
 */
const isCompactable = (item: MenuItem): boolean => {
  if (isSeparator(item) || isMenuGroup(item) || placementOf(item).collapse === undefined) {
    return false;
  }
  const { variant, icon, iconOnly } = item.properties;
  return variant === 'custom' || (!!icon && iconOnly === false && variant !== 'text' && variant !== 'switch');
};

/**
 * Collapses items while any row is too narrow, so the toolbar fills its container without overflowing it. First each
 * ranked item with a compact form takes it (highest rank first); then groups marked `fold` fold; then ranked items move
 * into the overflow menu, then the rest, last first. Each step is undone once the toolbar is wider than when it was
 * taken, or tried again once an item's content changes, so hidden items are never measured.
 */
const useCollapse = (
  menu: MenuActions,
  units: MenuItem[],
  rows: RefObject<(HTMLElement | null)[]>,
  bounds: HTMLElement | null | undefined,
): Collapsed => {
  const registry = useContext(RegistryContext);
  const steps = useMemo<CollapseStep[]>(() => {
    // A named group collapses as a submenu, which can only hold what a menu shows; an empty one takes no room to free.
    const canCollapse = (item: MenuItem) => {
      if (!isMenuable(item)) {
        return false;
      }
      if (!isPlainGroup(item)) {
        return true;
      }
      // A separator rules a menu as it does a row.
      const children = (registry.get(menu.items(item)) ?? []).filter((child) => !isSeparator(child));
      return children.length > 0 && children.every(isMenuable);
    };
    const ranked = units
      .map((item, index) => ({ item, rank: placementOf(item).collapse, index }))
      .filter(({ rank }) => rank !== undefined)
      .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || b.index - a.index)
      .map(({ item }) => item);
    const rest = units.filter((item) => placementOf(item).collapse === undefined && canCollapse(item)).reverse();
    const order = [...ranked.filter(canCollapse), ...rest];
    return [
      ...ranked.filter(isCompactable).map((item) => ({ kind: 'compact' as const, item })),
      ...order
        .filter((item) => isPlainGroup(item) && placementOf(item).fold)
        .map((item) => ({ kind: 'fold' as const, item })),
      ...order.map((item) => ({ kind: 'move' as const, item })),
    ];
  }, [registry, menu, units]);

  const [count, setCount] = useState(0);
  const thresholds = useRef<number[]>([]);
  const [width, setWidth] = useState(0);
  // Bumped when an item's own content (a custom item's children) changes.
  const [contentChanges, setContentChanges] = useState(0);
  const measuredChanges = useRef(contentChanges);
  // Ids rather than the items: `steps` is rebuilt whenever a caller passes a fresh `onAction`.
  const stepsKey = steps.map(({ kind, item }) => `${kind}:${item.id}`).join('\n');
  const unitsKey = units.map((item) => item.id).join('\n');
  const measuredUnits = useRef(unitsKey);

  // Each read forces a layout, so measure only when the items (a new label or icon-only flag yields new items), the
  // steps, the step count, the frame width or an item's content moved.
  useLayoutEffect(() => {
    if (steps.length === 0 && count === 0) {
      return;
    }
    const elements = rows.current.filter((row): row is HTMLElement => !!row);
    if (elements.length === 0) {
      return;
    }
    const width = (bounds ?? frameOf(elements[0])).clientWidth;
    // A toolbar not laid out yet (a closed drawer, a hidden panel) has no width to fit; it is measured once it has one.
    if (width === 0) {
      return;
    }
    // Content that shrank or an item that left (e.g. was hidden) may make room at this width for a step taken, so each
    // step is tried again.
    if (measuredChanges.current !== contentChanges || measuredUnits.current !== unitsKey) {
      measuredChanges.current = contentChanges;
      measuredUnits.current = unitsKey;
      thresholds.current.fill(0);
    }
    const overflowing = elements.some((row) => row.scrollWidth > row.clientWidth + 1);
    if (overflowing && count < steps.length) {
      thresholds.current[count] = width;
      setCount(count + 1);
    } else if (!overflowing && count > 0 && width > (thresholds.current[count - 1] ?? Infinity)) {
      setCount(count - 1);
    }
  }, [units, unitsKey, stepsKey, count, width, bounds, contentChanges]);

  // Re-render on resize only when something can collapse.
  const observed = steps.length > 0;
  useLayoutEffect(() => {
    const element = rows.current[0];
    if (!observed || !element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(bounds ?? frameOf(element));
    return () => observer.disconnect();
  }, [observed, rows, bounds]);

  // Content that changes inside an item leaves the items and the frame as they were, so neither observer above sees it.
  useLayoutEffect(() => {
    const elements = rows.current.filter((row): row is HTMLElement => !!row);
    if (!observed || elements.length === 0) {
      return;
    }
    // A step's own render changes the rows too; this observer is replaced then, which drops those records.
    const observer = new MutationObserver(() => setContentChanges((changes) => changes + 1));
    elements.forEach((row) => observer.observe(row, { childList: true, subtree: true, characterData: true }));
    return () => observer.disconnect();
  }, [observed, rows, units, count]);

  return useMemo(() => {
    const taken = steps.slice(0, count);
    return {
      moved: taken.filter(({ kind }) => kind === 'move').map(({ item }) => item),
      folded: new Set(taken.filter(({ kind }) => kind === 'fold').map(({ item }) => item.id)),
      compacted: new Set(taken.filter(({ kind }) => kind === 'compact').map(({ item }) => item.id)),
    };
  }, [steps, count]);
};

/** A folded group: its items in a dropdown, under the group's own label and icon. */
const FoldedGroup = ({ menu, group }: ItemProps<{ group: MenuItemGroup }>) => {
  const registry = useContext(RegistryContext);
  const dropdown = useMemo<MenuItemGroup<DropdownMenuItemGroupProperties>>(() => {
    const { label, icon, ...properties } = group.properties;
    return { ...group, properties: { ...properties, label, icon, variant: 'dropdownMenu' } };
  }, [group]);
  const holds = useMemo(() => heldTestIds(registry, menu, group).join(' '), [registry, menu, group]);
  return <DropdownToolbarItem menu={menu} group={dropdown} holds={holds} />;
};

/** The test ids of a group's items at any depth. */
const heldTestIds = (registry: Registry.AtomRegistry, menu: MenuActions, group: MenuItemGroup): string[] =>
  (registry.get(menu.items(group)) ?? []).flatMap((item) =>
    isSeparator(item)
      ? []
      : [
          ...(item.properties.testId ? [item.properties.testId as string] : []),
          ...(isMenuGroup(item) ? heldTestIds(registry, menu, item) : []),
        ],
  );

const setRef = <T,>(ref: ForwardedRef<T>, value: T | null) => {
  if (typeof ref === 'function') {
    ref(value);
  } else if (ref) {
    ref.current = value;
  }
};

//
// ActionToolbar
//

/** Each group's items from `base`, then from `extra`, so a second graph extends the first group by group. */
const mergeItems = (base: MenuItemsAccessor, extra: MenuItemsAccessor): MenuItemsAccessor => {
  const atoms = new Map<string, Atom.Atom<MenuItem[] | null>>();
  return (group) => {
    const key = group?.id ?? '';
    let atom = atoms.get(key);
    if (!atom) {
      atom = Atom.make((get) => {
        const own = get(base(group));
        const added = get(extra(group));
        return own || added ? [...(own ?? []), ...(added ?? [])] : null;
      });
      atoms.set(key, atom);
    }
    return atom;
  };
};

export type ActionToolbarProps = Partial<MenuActions> &
  Omit<Toolbar.RootProps, 'disabled' | 'children'> & {
    /** The toolbar is dimmed (still operable) while this attendable lacks attention, unless `alwaysActive`. */
    attendableId?: string;
    alwaysActive?: boolean;
    /**
     * Items another component adds to this toolbar, merged with its own group by group: root items follow the owner's,
     * and `MenuBuilder.extend(groupId, …)` adds to a named group.
     */
    customActions?: Atom.Atom<ActionGraphProps>;
    /**
     * The box whose width the toolbar may fill, measured to decide when collapsed items fit again; by default the
     * toolbar's own frame. A toolbar as wide as its content passes the box it sits in, or it never grows back.
     */
    bounds?: HTMLElement | null;
  };

/**
 * A toolbar driven from a `MenuActions`. Each item's `placement` puts it in the start or end zone of a row; a
 * plain named group renders inline and others extend it (`MenuBuilder.extend`); the overflow menu (⋮,
 * `TOOLBAR_OVERFLOW_ID`) ends the first row and takes collapsible items while a row is too narrow. One row renders as a
 * single `Toolbar.Root` (which takes the props and ref); more stack one per row. Hand-written controls join the graph as
 * `custom` items (`MenuBuilder.custom`), labels as `text` items.
 */
export const ActionToolbar = Util.composable<HTMLDivElement, ActionToolbarProps>(
  (
    // Controls join the graph as `custom` items, so `children` are dropped rather than rendered.
    {
      items,
      contributions,
      onAction,
      caller,
      iconSize,
      attendableId,
      alwaysActive,
      customActions,
      bounds,
      children: _,
      ...props
    },
    forwardedRef,
  ) => {
    // Called unconditionally (hooks), used only when no source was spread in.
    const standalone = useMenuActions();
    const custom = useMenuActions(customActions);
    const menu = useMemo<MenuActions>(
      () => ({
        items: customActions ? mergeItems(items ?? standalone.items, custom.items) : (items ?? standalone.items),
        contributions: contributions ?? standalone.contributions,
        onAction,
        caller,
        iconSize,
      }),
      [items, contributions, onAction, caller, iconSize, standalone, customActions, custom],
    );
    const { hasAttention } = useAttention(attendableId);

    const rootItems = useMenuItems(menu);
    const overflow =
      rootItems?.find((item): item is MenuItemGroup => isMenuGroup(item) && item.id === TOOLBAR_OVERFLOW_ID) ??
      defaultOverflowGroup;
    const placed = useMemo(() => (rootItems ?? []).filter((item) => item.id !== TOOLBAR_OVERFLOW_ID), [rootItems]);
    // Hidden items take no place, so they neither keep a separator nor open a row.
    const units = useMemo(() => placed.filter(isShown), [placed]);
    const rows = useRef<(HTMLElement | null)[]>([]);
    const { moved: collapsed, folded, compacted } = useCollapse(menu, units, rows, bounds);

    const rowCount = Math.max(1, ...units.map((item) => (placementOf(item).row ?? 0) + 1));
    // Sorted before hidden items and `keep` are filtered out, so an item's fallback order is its index in the whole zone
    // and hiding one item does not reorder the rest.
    const inZone = (row: number, zone: ToolbarZone, keep: (item: MenuItem) => boolean) =>
      byOrder(
        placed.filter((item) => {
          const placement = placementOf(item);
          return (placement.row ?? 0) === row && (placement.zone ?? 'start') === zone;
        }),
      ).filter((item) => isShown(item) && keep(item));
    const zone = (row: number, zone: ToolbarZone) =>
      trimSeparators(inZone(row, zone, (item) => !collapsed.includes(item)));
    const moved = Array.from({ length: rowCount }, (_, row) =>
      ZONES.flatMap((name) => [
        menuBreak(`${row}-${name}`),
        ...inZone(row, name, (item) => isSeparator(item) || collapsed.includes(item)),
      ]),
    ).flat();

    const renderRow = (row: number) => {
      const zones = ZONES.map((name) => ({ name, items: zone(row, name) }));
      const first = row === 0;
      return (
        <Toolbar.Root
          key={row}
          {...(first
            ? Util.composableProps(props, { classNames: attendableId })
            : { classNames: props.classNames, framed: props.framed })}
          data-row={rowCount > 1 ? row : undefined}
          inactive={!alwaysActive && !hasAttention}
          ref={(element: HTMLDivElement | null) => {
            rows.current[row] = element;
            first && setRef(forwardedRef, element);
          }}
        >
          {zones.map(({ name, items }, index) => (
            <Fragment key={name}>
              {/* A spacer pushes the end zone to the far right. */}
              {index > 0 && items.length > 0 && <Toolbar.Spacer />}
              {items.map((item, index) =>
                isPlainGroup(item) && folded.has(item.id) ? (
                  <FoldedGroup key={item.id} menu={menu} group={item} />
                ) : isPlainGroup(item) ? (
                  // A folding group holds the toolbar's own controls, so it is spaced like them rather than parted.
                  <InlineGroup
                    key={item.id}
                    menu={menu}
                    group={item}
                    separated={index > 0 && !placementOf(item).fold}
                  />
                ) : (
                  <MenuToolbarItem key={item.id} menu={menu} item={item} collapsed={compacted.has(item.id)} />
                ),
              )}
            </Fragment>
          ))}
          {first && <OverflowMenu menu={menu} group={overflow} collapsed={moved} />}
        </Toolbar.Root>
      );
    };

    return rowCount === 1 ? (
      renderRow(0)
    ) : (
      <div role='none' className='flex flex-col w-full min-w-0 min-h-fit'>
        {Array.from({ length: rowCount }, (_, row) => renderRow(row))}
      </div>
    );
  },
);

ActionToolbar.displayName = 'ActionToolbar';
