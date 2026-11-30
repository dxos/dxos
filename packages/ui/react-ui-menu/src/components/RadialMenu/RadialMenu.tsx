//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type KeyboardEvent,
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { type ThemedClassName } from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  ARROW_ANGLES,
  DEFAULT_GEOMETRY,
  type Point,
  type RadialMenuGeometry,
  type RadialTarget,
  clampCentre,
  distance,
  hitTest,
  isStrokeCommitted,
  nearestSlot,
  pointAt,
  slotAngles,
  wedgePath,
} from './geometry.ts';

//
// Model
//

/** One entry of the menu: a command, or (with `items`) a submenu. */
type RadialMenuItemData = {
  id: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  /** A submenu's entries; they replace the ring in place, around the same centre. */
  items?: readonly RadialMenuItemData[];
  testId?: string;
};

/** One ring: its items around `centre`; a submenu keeps its parent's centre, and the centre leads back. */
type RadialLevel = {
  items: readonly RadialMenuItemData[];
  /** The submenu's own item; undefined at the root. */
  parent?: RadialMenuItemData;
  centre: Point;
  angles: number[];
};

/** A slot of the current ring, as `Content` renders it. */
type RadialSlot = { index: number; angle: number; item?: RadialMenuItemData };

const slotsOf = (level: RadialLevel): RadialSlot[] =>
  level.angles.map((angle, index) => ({ index, angle, item: level.items[index] }));

const makeLevel = (items: readonly RadialMenuItemData[], centre: Point, parent?: RadialMenuItemData) => ({
  items,
  parent,
  centre,
  angles: slotAngles(items.length),
});

/** Where the gesture is: which slot is pointed at, and whether a held button is drawing a stroke. */
type Gesture = {
  hovered: RadialTarget;
  /** Where a held button went down; undefined while no button is held. */
  pressOrigin?: Point;
  /** The held button has moved past the drag threshold: release selects. */
  marking: boolean;
  /** The press opened the menu (a right-click), so its plain release must not select. */
  openingPress: boolean;
  /**
   * Where a stroke opened the current submenu: the pointer is already out on the ring there, so it points at nothing
   * until it moves on, and commits another submenu only a stroke length further.
   */
  settle?: Point;
};

const IDLE: Gesture = { hovered: { kind: 'centre' }, marking: false, openingPress: false };

//
// Context
//

type RadialMenuContextValue = {
  open: boolean;
  level?: RadialLevel;
  depth: number;
  hovered: RadialTarget;
  geometry: RadialMenuGeometry;
  menuId: string;
  openAt: (point: Point, pressed: boolean) => void;
  setGesture: (update: (gesture: Gesture) => Gesture) => void;
  gestureRef: { current: Gesture };
  levelsRef: { current: RadialLevel[] };
  activate: (target: RadialTarget) => void;
  back: () => void;
  push: (item: RadialMenuItemData, settle?: Point) => void;
};

const [RadialMenuProvider, useRadialMenuContext] = Hooks.createContext<RadialMenuContextValue>('RadialMenu.Root');

//
// Root
//

type RadialMenuRootProps = PropsWithChildren<{
  items: readonly RadialMenuItemData[];
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Where (client px) the menu opens when the host opens it rather than `Trigger`. */
  position?: Point;
  /** Called with the chosen command and the submenus it was reached through. */
  onSelect?: (item: RadialMenuItemData, path: readonly RadialMenuItemData[]) => void;
  geometry?: Partial<RadialMenuGeometry>;
}>;

/**
 * A pie menu: items in a ring around the pointer, submenus replacing the ring in place, selection by direction. A click
 * or a held stroke released over a slice selects it; a held stroke that travels past the commit radius opens a submenu,
 * so a practised user draws a command without looking.
 */
const RadialMenuRoot = ({
  children,
  items,
  open: openProp,
  defaultOpen,
  onOpenChange,
  position,
  onSelect,
  geometry: geometryProp,
}: RadialMenuRootProps) => {
  const geometry = useMemo(() => ({ ...DEFAULT_GEOMETRY, ...geometryProp }), [geometryProp]);
  const [open = false, setOpen] = Hooks.useControllableState({
    prop: openProp,
    defaultProp: defaultOpen,
    onChange: onOpenChange,
  });
  const menuId = Hooks.useId('radial-menu');
  const [levels, setLevelsState] = useState<RadialLevel[]>([]);
  const levelsRef = useRef<RadialLevel[]>([]);
  const setLevels = useCallback((next: RadialLevel[]) => {
    levelsRef.current = next;
    setLevelsState(next);
  }, []);
  const [gesture, setGestureState] = useState<Gesture>(IDLE);
  const gestureRef = useRef<Gesture>(IDLE);
  const setGesture = useCallback((update: (gesture: Gesture) => Gesture) => {
    gestureRef.current = update(gestureRef.current);
    setGestureState(gestureRef.current);
  }, []);

  const reset = useCallback(
    (centre: Point, pressed: boolean) => {
      const margin = geometry.radius + geometry.deadZone;
      const clamped =
        typeof window === 'undefined' ? centre : clampCentre(centre, window.innerWidth, window.innerHeight, margin);
      setLevels([makeLevel(items, clamped)]);
      setGesture(() => ({ ...IDLE, pressOrigin: pressed ? centre : undefined, openingPress: pressed }));
    },
    [items, geometry, setLevels, setGesture],
  );

  const openAt = useCallback(
    (point: Point, pressed: boolean) => {
      reset(point, pressed);
      setOpen(true);
    },
    [reset, setOpen],
  );

  // A host that opens the menu itself (controlled `open`) gives the centre as `position`.
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open && !wasOpen.current && levelsRef.current.length === 0) {
      reset(position ?? { x: 0, y: 0 }, false);
    }
    if (!open && wasOpen.current) {
      setLevels([]);
      setGesture(() => IDLE);
    }
    wasOpen.current = open;
  }, [open, position, reset, setLevels, setGesture]);

  const close = useCallback(() => setOpen(false), [setOpen]);

  const push = useCallback(
    (item: RadialMenuItemData, settle?: Point) => {
      const current = levelsRef.current;
      const top = current[current.length - 1];
      if (!top || !item.items) {
        return;
      }
      setLevels([...current, makeLevel(item.items, top.centre, item)]);
      setGesture((gesture) => ({ ...gesture, hovered: { kind: 'centre' }, settle }));
    },
    [setLevels, setGesture],
  );

  const back = useCallback(() => {
    const current = levelsRef.current;
    if (current.length <= 1) {
      close();
    } else {
      setLevels(current.slice(0, -1));
      setGesture((gesture) => ({ ...gesture, hovered: { kind: 'centre' }, settle: undefined }));
    }
  }, [close, setLevels, setGesture]);

  const activate = useCallback(
    (target: RadialTarget) => {
      const current = levelsRef.current;
      const top = current[current.length - 1];
      if (!top) {
        return;
      }
      if (target.kind === 'centre') {
        back();
        return;
      }
      const slot = slotsOf(top)[target.index];
      if (!slot) {
        return;
      }
      if (slot.item && !slot.item.disabled) {
        if (slot.item.items) {
          push(slot.item);
        } else {
          const path = current.flatMap((level) => (level.parent ? [level.parent] : []));
          close();
          onSelect?.(slot.item, path);
        }
      }
    },
    [back, push, close, onSelect],
  );

  return (
    <RadialMenuProvider
      open={open}
      level={levels[levels.length - 1]}
      depth={levels.length}
      hovered={gesture.hovered}
      geometry={geometry}
      menuId={menuId}
      openAt={openAt}
      setGesture={setGesture}
      gestureRef={gestureRef}
      levelsRef={levelsRef}
      activate={activate}
      back={back}
      push={push}
    >
      {children}
    </RadialMenuProvider>
  );
};

RadialMenuRoot.displayName = 'RadialMenu.Root';

//
// Trigger
//

type RadialMenuTriggerProps = ThemedClassName<PropsWithChildren<{ disabled?: boolean }>>;

/** The surface whose right-click opens the menu at the pointer; a button still held there starts a stroke. */
const RadialMenuTrigger = ({ children, classNames, disabled }: RadialMenuTriggerProps) => {
  const { openAt } = useRadialMenuContext('RadialMenu.Trigger');
  const handleContextMenu = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (disabled) {
        return;
      }
      event.preventDefault();
      // `contextmenu` fires on press on macOS and Linux (the button is still down) and on release on Windows.
      openAt({ x: event.clientX, y: event.clientY }, event.buttons !== 0);
    },
    [disabled, openAt],
  );
  return (
    <div data-scope='radial-menu' data-part='trigger' className={mx(classNames)} onContextMenu={handleContextMenu}>
      {children}
    </div>
  );
};

RadialMenuTrigger.displayName = 'RadialMenu.Trigger';

//
// Content
//

type RadialMenuContentProps = ThemedClassName<{
  /** Renders the ring; by default the centre and one `Item` per slot. */
  children?: (slots: RadialSlot[]) => ReactNode;
  /** The portal's host; the document body by default. */
  container?: HTMLElement;
}>;

const defaultRing = (slots: RadialSlot[]) => (
  <>
    <RadialMenuCenter />
    {slots.map((slot) => (
      <RadialMenuItem key={slot.index} slot={slot} />
    ))}
  </>
);

/**
 * The open ring, portalled over a full-screen layer that takes every pointer event while the menu is open, so the
 * surface under it does not also react to the stroke.
 */
const RadialMenuContent = ({ children = defaultRing, classNames, container }: RadialMenuContentProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { open, level, depth, hovered, geometry, menuId, setGesture, gestureRef, levelsRef, activate, back, push } =
    useRadialMenuContext('RadialMenu.Content');
  const menuRef = useRef<HTMLDivElement>(null);

  // Focus moves into the ring while it is open and back to where it was once it closes.
  useEffect(() => {
    if (!open) {
      return;
    }
    const previous = document.activeElement;
    return () => {
      if (previous instanceof HTMLElement) {
        previous.focus();
      }
    };
  }, [open]);
  useLayoutEffect(() => {
    menuRef.current?.focus();
  }, [open, depth]);

  // Window listeners in the capture phase see the stroke even when the surface under the menu captured the pointer.
  useEffect(() => {
    if (!open) {
      return;
    }
    const top = () => levelsRef.current[levelsRef.current.length - 1];
    const handleMove = (event: PointerEvent) => {
      const current = top();
      if (!current) {
        return;
      }
      const point = { x: event.clientX, y: event.clientY };
      const { marking, settle } = gestureRef.current;
      const settled = settle === undefined ? Infinity : distance(settle, point);
      const target: RadialTarget =
        settled < geometry.dragThreshold
          ? { kind: 'centre' }
          : hitTest(current.centre, point, current.angles, geometry);
      // A host that opened the menu itself (a canvas's right-press) leaves that button down without a recorded press.
      const adopted = gestureRef.current.pressOrigin === undefined && event.buttons !== 0;
      const pressOrigin = adopted ? current.centre : gestureRef.current.pressOrigin;
      const held = event.buttons !== 0 && pressOrigin !== undefined;
      const drawing = held && (marking || distance(pressOrigin, point) > geometry.dragThreshold);
      setGesture((gesture) => ({
        ...gesture,
        hovered: target,
        marking: drawing,
        ...(adopted ? { pressOrigin, openingPress: true } : {}),
        ...(event.buttons === 0 ? { pressOrigin: undefined, openingPress: false, settle: undefined } : {}),
      }));
      const committed =
        target.kind === 'slot' && isStrokeCommitted(target.distance, geometry) && settled >= geometry.strokeLength;
      if (drawing && committed) {
        const item = slotsOf(current)[target.index]?.item;
        if (item?.items && !item.disabled) {
          push(item, point);
        }
      }
    };
    const handleDown = (event: PointerEvent) => {
      if (event.button === 2) {
        return;
      }
      const point = { x: event.clientX, y: event.clientY };
      setGesture((gesture) => ({ ...gesture, pressOrigin: point, marking: false, openingPress: false }));
    };
    const handleUp = (event: PointerEvent) => {
      const current = top();
      const { pressOrigin, marking, openingPress, settle } = gestureRef.current;
      const point = { x: event.clientX, y: event.clientY };
      const target = gestureRef.current.hovered;
      setGesture((gesture) => ({
        ...gesture,
        pressOrigin: undefined,
        marking: false,
        openingPress: false,
        settle: undefined,
      }));
      // A release still where a stroke opened the submenu selects nothing: the submenu stays open for a click.
      const resting = settle !== undefined && distance(settle, point) < geometry.dragThreshold;
      if (!current || pressOrigin === undefined || (openingPress && !marking) || resting) {
        return;
      }
      activate(marking ? target : hitTest(current.centre, point, current.angles, geometry));
    };
    window.addEventListener('pointermove', handleMove, true);
    window.addEventListener('pointerdown', handleDown, true);
    window.addEventListener('pointerup', handleUp, true);
    return () => {
      window.removeEventListener('pointermove', handleMove, true);
      window.removeEventListener('pointerdown', handleDown, true);
      window.removeEventListener('pointerup', handleUp, true);
    };
  }, [open, geometry, gestureRef, levelsRef, setGesture, activate, push]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (!level) {
        return;
      }
      const count = level.angles.length;
      const current = hovered.kind === 'slot' ? hovered.index : -1;
      const hover = (index: number | undefined) =>
        index !== undefined && setGesture((gesture) => ({ ...gesture, hovered: { kind: 'slot', index, distance: 0 } }));
      const arrow = ARROW_ANGLES[event.key];
      if (arrow !== undefined) {
        hover(nearestSlot(arrow, level.angles));
      } else if (event.key === 'Tab' && count > 0) {
        hover(current < 0 ? (event.shiftKey ? count - 1 : 0) : (current + (event.shiftKey ? count - 1 : 1)) % count);
      } else if (event.key === 'Enter' || event.key === ' ') {
        activate(hovered);
      } else if (event.key === 'Escape' || event.key === 'Backspace') {
        back();
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
    [level, hovered, setGesture, activate, back],
  );

  if (!open || !level || typeof document === 'undefined') {
    return null;
  }

  const slots = slotsOf(level);
  const hoveredSlot = hovered.kind === 'slot' ? slots[hovered.index] : undefined;
  return createPortal(
    <div
      data-scope='radial-menu'
      data-part='overlay'
      className='fixed inset-0 touch-none select-none'
      style={{ zIndex: 'var(--dx-layer-popup)' }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        ref={menuRef}
        role='menu'
        tabIndex={-1}
        aria-label={level.parent?.label ?? t('radial-menu.label')}
        aria-activedescendant={hoveredSlot ? `${menuId}-${hoveredSlot.index}` : undefined}
        data-scope='radial-menu'
        data-part='content'
        data-depth={depth}
        className={mx('absolute size-0 outline-none', classNames)}
        style={{ left: level.centre.x, top: level.centre.y }}
        onKeyDown={handleKeyDown}
      >
        <RadialMenuWedges slots={slots} hovered={hoveredSlot} geometry={geometry} />
        {children(slots)}
      </div>
    </div>,
    container ?? document.body,
  );
};

RadialMenuContent.displayName = 'RadialMenu.Content';

/** The ring's backdrop, with the pointed-at slot's wedge lit, so the whole wedge reads as the target. */
const RadialMenuWedges = ({
  slots,
  hovered,
  geometry,
}: {
  slots: RadialSlot[];
  hovered?: RadialSlot;
  geometry: RadialMenuGeometry;
}) => {
  const outer = geometry.radius + 28;
  const inner = geometry.deadZone;
  const halfWidth = slots.length > 0 ? 180 / slots.length : 0;
  return (
    <svg
      aria-hidden
      className='absolute pointer-events-none overflow-visible'
      style={{ left: 0, top: 0, width: 1, height: 1 }}
    >
      <circle
        r={(outer + inner) / 2}
        fill='none'
        strokeWidth={outer - inner}
        className='stroke-[var(--color-popover-surface)] opacity-80'
      />
      {hovered && (
        <path
          d={wedgePath(hovered.angle, halfWidth, inner, outer)}
          className='fill-[var(--color-accent-bg)] opacity-25'
          data-part='wedge'
        />
      )}
    </svg>
  );
};

//
// Center
//

type RadialMenuCenterProps = ThemedClassName<{}>;

/**
 * The centre disc: the pointed-at item's name, or where the centre leads; in a submenu it carries a back arrow, as the
 * centre is the only way back to the parent ring.
 */
const RadialMenuCenter = ({ classNames }: RadialMenuCenterProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { level, hovered, geometry, depth } = useRadialMenuContext('RadialMenu.Center');
  if (!level) {
    return null;
  }
  const slot = hovered.kind === 'slot' ? slotsOf(level)[hovered.index] : undefined;
  const label = slot ? slot.item?.label : depth > 1 ? t('radial-menu.back') : t('radial-menu.close');
  const size = geometry.deadZone * 2;
  return (
    <div
      data-scope='radial-menu'
      data-part='center'
      data-highlighted={hovered.kind === 'centre' ? '' : undefined}
      className={mx(
        'absolute grid place-items-center rounded-full text-center text-xs px-1 dx-popup',
        'bg-popover-surface data-[highlighted]:text-[var(--color-fg-muted)]',
        classNames,
      )}
      style={{ width: size, height: size, left: -size / 2, top: -size / 2, minWidth: 0 }}
    >
      <span className='flex flex-col items-center'>
        {!slot && depth > 1 && <Icon.Icon icon='ph--arrow-u-up-left--regular' size='sm' />}
        <span className='line-clamp-2'>{label}</span>
      </span>
    </div>
  );
};

RadialMenuCenter.displayName = 'RadialMenu.Center';

//
// Item
//

type RadialMenuItemProps = ThemedClassName<{ slot: RadialSlot }>;

/** One slice's button, on the ring in its slot's direction. */
const RadialMenuItem = ({ slot, classNames }: RadialMenuItemProps) => {
  const { hovered, geometry, menuId } = useRadialMenuContext('RadialMenu.Item');
  const at = pointAt({ x: 0, y: 0 }, slot.angle, geometry.radius);
  // A submenu's marker sits on the item's outer edge, the way the stroke continues.
  const dot = pointAt({ x: 0, y: 0 }, slot.angle, 24);
  const highlighted = hovered.kind === 'slot' && hovered.index === slot.index;
  const label = slot.item?.label ?? '';
  const icon = slot.item?.icon;
  return (
    <div
      id={`${menuId}-${slot.index}`}
      role='menuitem'
      aria-label={label}
      aria-disabled={slot.item?.disabled || undefined}
      aria-haspopup={slot.item?.items ? 'menu' : undefined}
      data-scope='radial-menu'
      data-part='item'
      data-highlighted={highlighted ? '' : undefined}
      data-disabled={slot.item?.disabled ? '' : undefined}
      data-testid={slot.item?.testId}
      className={mx(
        'absolute grid place-items-center rounded-full dx-popup bg-popover-surface',
        'data-[highlighted]:bg-[var(--color-accent-bg)] data-[highlighted]:text-[var(--color-accent-fg)] data-[disabled]:opacity-50',
        icon ? 'size-10' : 'h-8 px-3 text-sm whitespace-nowrap',
        classNames,
      )}
      style={{ left: at.x, top: at.y, transform: 'translate(-50%, -50%)', minWidth: 0 }}
    >
      {icon ? <Icon.Icon icon={icon} size='lg' /> : label}
      {slot.item?.items && (
        <span
          aria-hidden
          className='absolute size-1.5 rounded-full bg-[var(--color-separator)]'
          style={{ left: `calc(50% + ${dot.x}px)`, top: `calc(50% + ${dot.y}px)`, transform: 'translate(-50%, -50%)' }}
        />
      )}
    </div>
  );
};

RadialMenuItem.displayName = 'RadialMenu.Item';

//
// Exports
//

export {
  RadialMenuCenter as Center,
  RadialMenuContent as Content,
  RadialMenuItem as Item,
  RadialMenuRoot as Root,
  RadialMenuTrigger as Trigger,
  useRadialMenuContext,
};

export type {
  RadialMenuCenterProps as CenterProps,
  RadialMenuContentProps as ContentProps,
  RadialMenuGeometry as Geometry,
  RadialMenuItemData as ItemData,
  RadialMenuItemProps as ItemProps,
  Point,
  RadialMenuRootProps as RootProps,
  RadialSlot as Slot,
  RadialMenuTriggerProps as TriggerProps,
};
