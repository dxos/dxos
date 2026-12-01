//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type CSSProperties,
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
  type Point,
  type RadialMenuGeometry,
  type RadialMenuSize,
  type RadialTarget,
  type Ring,
  SIZE_GEOMETRY,
  STEP_KEYS,
  arcAngles,
  arcPath,
  arcStep,
  clampCentre,
  distance,
  hitTest,
  isStrokeCommitted,
  pointAt,
  ringAngles,
  ringRadius,
  stepSlot,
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
  /** Whether the item is the current choice of a set (a radio item); undefined for a plain command. */
  checked?: boolean;
  /** A submenu's entries. */
  items?: readonly RadialMenuItemData[];
  /**
   * A fixed direction in the inner ring (degrees, 0 up, clockwise), so the item keeps it whatever else the ring holds;
   * items without one fill the gaps in list order. Ignored on an arc.
   */
  angle?: number;
  testId?: string;
};

/**
 * How a submenu opens: `replace` swaps the ring for the submenu around the same centre; `arc` lays the submenu out on an
 * arc beyond the hovered slice, any number of arcs deep, and a click on a submenu still replaces the ring.
 */
type RadialMenuSubmenuLayout = 'replace' | 'arc';

/** Each size's item, icon, label and centre text classes. */
const SIZE_STYLES: Record<RadialMenuSize, { item: string; icon: 'md' | 'lg' | 'xl'; label: string; centre: string }> = {
  sm: { item: 'size-8', icon: 'md', label: 'h-6 px-2 text-xs', centre: 'text-xs' },
  md: { item: 'size-10', icon: 'lg', label: 'h-8 px-3 text-sm', centre: 'text-sm' },
  lg: { item: 'size-12', icon: 'xl', label: 'h-10 px-4 text-base', centre: 'text-base' },
};

/** How the rings' backdrop is drawn: `solid` (the default) is opaque and outlined; `translucent` shows the surface through. */
type RadialMenuSurface = 'solid' | 'translucent';

/** One level of replacement: its items around `centre`; the centre leads back to the level it replaced. */
type RadialLevel = {
  items: readonly RadialMenuItemData[];
  /** The submenu's own item; undefined at the root. */
  parent?: RadialMenuItemData;
  /** The arcs' submenus the parent was picked from, outermost last, so a selection's path keeps them. */
  via: readonly RadialMenuItemData[];
  centre: Point;
};

/** A ring of the current level: the full inner ring, or an arc a hovered submenu opened further out. */
type RadialRing = Ring & {
  items: readonly RadialMenuItemData[];
  /** The submenu item whose arc this is; undefined for the inner ring. */
  parent?: RadialMenuItemData;
};

/** A slot of one of the rings, as `Content` renders it. */
type RadialSlot = { ring: number; index: number; angle: number; radius: number; item?: RadialMenuItemData };

const makeLevel = (
  items: readonly RadialMenuItemData[],
  centre: Point,
  parent?: RadialMenuItemData,
  via: readonly RadialMenuItemData[] = [],
): RadialLevel => ({
  items,
  parent,
  via,
  centre,
});

/** The submenus of the arcs out to `ring`, innermost first. */
const arcParents = (rings: readonly RadialRing[], ring: number): RadialMenuItemData[] =>
  rings.slice(1, ring + 1).flatMap((arc) => (arc.parent ? [arc.parent] : []));

/** The inner ring plus one arc per expanded submenu: `expansion[k]` is the index, in ring k, of the item opened. */
const ringsOf = (level: RadialLevel, expansion: readonly number[], geometry: RadialMenuGeometry): RadialRing[] => {
  const rings: RadialRing[] = [
    { items: level.items, angles: ringAngles(level.items.map((item) => item.angle)), radius: ringRadius(0, geometry) },
  ];
  expansion.forEach((index, ring) => {
    const inner = rings[ring];
    const item = inner?.items[index];
    const angle = inner?.angles[index];
    if (rings.length !== ring + 1 || !item?.items || item.disabled || angle === undefined) {
      return;
    }
    const radius = ringRadius(ring + 1, geometry);
    const step = arcStep(radius, geometry.arcSpacing);
    rings.push({
      items: item.items,
      parent: item,
      angles: arcAngles(angle, item.items.length, step),
      radius,
      step,
      angle,
    });
  });
  return rings;
};

const slotsOf = (rings: readonly RadialRing[]): RadialSlot[] =>
  rings.flatMap((ring, ringIndex) =>
    ring.angles.map((angle, index) => ({
      ring: ringIndex,
      index,
      angle,
      radius: ring.radius,
      item: ring.items[index],
    })),
  );

const itemAt = (rings: readonly RadialRing[], target: RadialTarget): RadialMenuItemData | undefined =>
  target.kind === 'slot' ? rings[target.ring]?.items[target.index] : undefined;

const isOpenable = (item?: RadialMenuItemData): item is RadialMenuItemData & { items: readonly RadialMenuItemData[] } =>
  !!item?.items && !item.disabled;

/** The arcs left open once `target` is pointed at: those leading to it, plus its own if it is a submenu. */
const expansionFor = (rings: readonly RadialRing[], expansion: readonly number[], target: RadialTarget): number[] => {
  if (target.kind === 'centre') {
    return [];
  }
  // Past the rings, or in a free gap, the open arcs stay, so a pointer overshooting an arc does not collapse it.
  if (target.kind === 'outside' || target.kind === 'gap') {
    return [...expansion];
  }
  const kept = expansion.slice(0, target.ring);
  return isOpenable(itemAt(rings, target)) ? [...kept, target.index] : kept;
};

/** Whether `next` keeps every arc `expansion` has open (it may open more). */
const keepsArcs = (expansion: readonly number[], next: readonly number[]): boolean =>
  expansion.length <= next.length && expansion.every((index, ring) => next[ring] === index);

/** How long (ms) an open arc survives the pointer crossing a sibling slot on its way out to the arc. */
const DEFAULT_TRANSIT_DELAY = 300;

/** Where the gesture is: which slot is pointed at, and whether a held button is drawing a stroke. */
type Gesture = {
  hovered: RadialTarget;
  /** The submenus whose arcs are open, one index per ring (arc layout only). */
  expansion: readonly number[];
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
  /** Where the menu was asked to open, before clamping on screen: a press the host left held is measured from here. */
  opening?: Point;
};

const IDLE: Gesture = { hovered: { kind: 'centre' }, expansion: [], marking: false, openingPress: false };

//
// Context
//

type RadialMenuContextValue = {
  open: boolean;
  level?: RadialLevel;
  rings: RadialRing[];
  depth: number;
  hovered: RadialTarget;
  expansion: readonly number[];
  geometry: RadialMenuGeometry;
  submenuLayout: RadialMenuSubmenuLayout;
  transitDelay: number;
  size: RadialMenuSize;
  surface: RadialMenuSurface;
  menuId: string;
  openAt: (point: Point, pressed: boolean) => void;
  setGesture: (update: (gesture: Gesture) => Gesture) => void;
  gestureRef: { current: Gesture };
  levelsRef: { current: RadialLevel[] };
  /** The rings as they are now, read from refs so window listeners never see a stale render. */
  currentRings: () => RadialRing[];
  activate: (target: RadialTarget) => void;
  back: () => void;
  push: (item: RadialMenuItemData, settle?: Point, via?: readonly RadialMenuItemData[]) => void;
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
  /** How submenus open; `replace` by default. */
  submenuLayout?: RadialMenuSubmenuLayout;
  /**
   * How long (ms) an open arc stays while the pointer crosses a sibling slot, so a diagonal path out to the arc's far
   * end does not close it; resting on the sibling that long opens the sibling's arc instead. 0 closes at once.
   */
  transitDelay?: number;
  /** The size it is drawn at, `sm` by default; `geometry` overrides the size's distances. */
  size?: RadialMenuSize;
  /** How the rings' backdrop is drawn; `solid` by default, so the menu reads against any canvas. */
  surface?: RadialMenuSurface;
}>;

/**
 * A pie menu: items in a ring around the pointer, selection by direction. A click or a held stroke released over a
 * slice selects it. Submenus either replace the ring in place, where a held stroke that travels past the commit radius
 * opens one, so a practised user draws a command without looking; or open on hover as arcs beyond their slice.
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
  submenuLayout = 'replace',
  transitDelay = DEFAULT_TRANSIT_DELAY,
  size = 'sm',
  surface = 'solid',
}: RadialMenuRootProps) => {
  const geometry = useMemo(() => ({ ...SIZE_GEOMETRY[size], ...geometryProp }), [size, geometryProp]);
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

  const level = levels[levels.length - 1];
  const rings = useMemo(
    () => (level ? ringsOf(level, gesture.expansion, geometry) : []),
    [level, gesture.expansion, geometry],
  );
  const currentRings = useCallback(() => {
    const top = levelsRef.current[levelsRef.current.length - 1];
    return top ? ringsOf(top, gestureRef.current.expansion, geometry) : [];
  }, [geometry]);

  const reset = useCallback(
    (centre: Point, pressed: boolean) => {
      // Arcs reach further out than the ring, so the first one is kept on screen too.
      const margin = ringRadius(submenuLayout === 'arc' ? 1 : 0, geometry) + geometry.deadZone;
      const clamped =
        typeof window === 'undefined' ? centre : clampCentre(centre, window.innerWidth, window.innerHeight, margin);
      setLevels([makeLevel(items, clamped)]);
      setGesture(() => ({
        ...IDLE,
        pressOrigin: pressed ? centre : undefined,
        openingPress: pressed,
        opening: centre,
      }));
    },
    [items, geometry, submenuLayout, setLevels, setGesture],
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
    (item: RadialMenuItemData, settle?: Point, via?: readonly RadialMenuItemData[]) => {
      const current = levelsRef.current;
      const top = current[current.length - 1];
      if (!top || !item.items) {
        return;
      }
      setLevels([...current, makeLevel(item.items, top.centre, item, via)]);
      setGesture((gesture) => ({ ...gesture, hovered: { kind: 'centre' }, expansion: [], settle }));
    },
    [setLevels, setGesture],
  );

  const back = useCallback(() => {
    const current = levelsRef.current;
    if (current.length <= 1) {
      close();
    } else {
      setLevels(current.slice(0, -1));
      setGesture((gesture) => ({ ...gesture, hovered: { kind: 'centre' }, expansion: [], settle: undefined }));
    }
  }, [close, setLevels, setGesture]);

  const activate = useCallback(
    (target: RadialTarget) => {
      if (target.kind === 'centre') {
        back();
        return;
      }
      if (target.kind === 'outside') {
        close();
        return;
      }
      if (target.kind === 'gap') {
        return;
      }
      const current = currentRings();
      const item = itemAt(current, target);
      if (!item || item.disabled) {
        return;
      }
      const arcs = arcParents(current, target.ring);
      if (item.items) {
        push(item, undefined, arcs);
      } else {
        const parents = levelsRef.current.flatMap((level) => (level.parent ? [...level.via, level.parent] : []));
        close();
        onSelect?.(item, [...parents, ...arcs]);
      }
    },
    [currentRings, back, push, close, onSelect],
  );

  return (
    <RadialMenuProvider
      open={open}
      level={level}
      rings={rings}
      depth={levels.length}
      hovered={gesture.hovered}
      expansion={gesture.expansion}
      geometry={geometry}
      submenuLayout={submenuLayout}
      transitDelay={transitDelay}
      size={size}
      surface={surface}
      menuId={menuId}
      openAt={openAt}
      setGesture={setGesture}
      gestureRef={gestureRef}
      levelsRef={levelsRef}
      currentRings={currentRings}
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
  /** Renders the rings; by default the centre and one `Item` per slot. */
  children?: (slots: RadialSlot[]) => ReactNode;
  /** The portal's host; the document body by default. */
  container?: HTMLElement;
}>;

const defaultRing = (slots: RadialSlot[]) => (
  <>
    <RadialMenuCenter />
    {slots.map((slot) => (
      <RadialMenuItem key={`${slot.ring}-${slot.index}`} slot={slot} />
    ))}
  </>
);

/**
 * The open rings, portalled over a full-screen layer that takes every pointer event while the menu is open, so the
 * surface under it does not also react to the stroke.
 */
const RadialMenuContent = ({ children = defaultRing, classNames, container }: RadialMenuContentProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const {
    open,
    level,
    rings,
    depth,
    hovered,
    geometry,
    submenuLayout,
    transitDelay,
    surface,
    menuId,
    setGesture,
    gestureRef,
    levelsRef,
    currentRings,
    activate,
    back,
    push,
  } = useRadialMenuContext('RadialMenu.Content');
  const menuRef = useRef<HTMLDivElement>(null);
  // A pending close of the open arcs while the pointer crosses a sibling, keyed by that sibling's slot; a ref, so the
  // keyboard can cancel what the pointer started.
  const transitRef = useRef<{ ring: number; index: number; timer: ReturnType<typeof setTimeout> }>(undefined);
  const cancelTransit = useCallback(() => {
    clearTimeout(transitRef.current?.timer);
    transitRef.current = undefined;
  }, []);

  // Focus moves into the ring while it is open and back to where it was once it closes; the capture is a layout effect
  // declared first, so it reads the host's focus before the ring takes it.
  useLayoutEffect(() => {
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
      // A host that opened the menu itself (a canvas's right-press) leaves that button down without a recorded press.
      const adopted = gestureRef.current.pressOrigin === undefined && event.buttons !== 0;
      const pressOrigin = adopted ? (gestureRef.current.opening ?? current.centre) : gestureRef.current.pressOrigin;
      const held = event.buttons !== 0 && pressOrigin !== undefined;
      const drawing = held && (marking || distance(pressOrigin, point) > geometry.dragThreshold);
      // A stroke picks by direction however far it goes; a pointer merely past the rings points at nothing.
      const ringsNow = currentRings();
      const target: RadialTarget =
        settled < geometry.dragThreshold
          ? { kind: 'centre' }
          : hitTest(current.centre, point, ringsNow, geometry, drawing ? undefined : geometry.band);
      const arcs = gestureRef.current.expansion;
      const next = submenuLayout === 'arc' ? expansionFor(ringsNow, arcs, target) : [];
      // Crossing a sibling holds the arcs open for the transit delay; one that is still pointed at then takes over.
      const crossing = transitDelay > 0 && target.kind === 'slot' && !keepsArcs(arcs, next);
      if (!crossing || target.kind !== 'slot') {
        cancelTransit();
      } else if (transitRef.current?.ring !== target.ring || transitRef.current.index !== target.index) {
        // Each sibling gets the whole delay: moving on to another restarts it.
        cancelTransit();
        const { ring, index } = target;
        transitRef.current = {
          ring,
          index,
          timer: setTimeout(() => {
            transitRef.current = undefined;
            setGesture((gesture) =>
              gesture.hovered.kind === 'slot' && gesture.hovered.ring === ring && gesture.hovered.index === index
                ? { ...gesture, expansion: expansionFor(currentRings(), gesture.expansion, gesture.hovered) }
                : gesture,
            );
          }, transitDelay),
        };
      }
      const expansion = crossing ? arcs : next;
      setGesture((gesture) => ({
        ...gesture,
        hovered: target,
        expansion,
        marking: drawing,
        ...(adopted ? { pressOrigin, openingPress: true } : {}),
        ...(event.buttons === 0 ? { pressOrigin: undefined, openingPress: false, settle: undefined } : {}),
      }));
      // Arcs open on hover, so only the replacing layout commits a submenu at the end of a stroke.
      const committed =
        submenuLayout === 'replace' &&
        target.kind === 'slot' &&
        isStrokeCommitted(target.distance, geometry) &&
        settled >= geometry.strokeLength;
      if (drawing && committed) {
        const item = itemAt(ringsNow, target);
        if (isOpenable(item)) {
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
      cancelTransit();
      // A click past the rings cancels the menu.
      activate(marking ? target : hitTest(current.centre, point, currentRings(), geometry, geometry.band));
    };
    window.addEventListener('pointermove', handleMove, true);
    window.addEventListener('pointerdown', handleDown, true);
    window.addEventListener('pointerup', handleUp, true);
    return () => {
      cancelTransit();
      window.removeEventListener('pointermove', handleMove, true);
      window.removeEventListener('pointerdown', handleDown, true);
      window.removeEventListener('pointerup', handleUp, true);
    };
  }, [
    open,
    geometry,
    submenuLayout,
    transitDelay,
    gestureRef,
    levelsRef,
    currentRings,
    setGesture,
    activate,
    push,
    cancelTransit,
  ]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (!level) {
        return;
      }
      const ring = hovered.kind === 'slot' ? hovered.ring : 0;
      const step = event.key === 'Tab' ? (event.shiftKey ? -1 : 1) : STEP_KEYS[event.key];
      const item = itemAt(rings, hovered);
      // A key that changes the menu takes over from the pointer, so a sibling the pointer was crossing no longer opens
      // its arc; a key that changes nothing leaves the pending transit alone.
      if (step !== undefined) {
        // The full ring wraps round; an arc stops at its ends.
        const items = rings[ring]?.items ?? [];
        const current = hovered.kind === 'slot' ? hovered.index : -1;
        const index = stepSlot(current, items.length, step, (slot) => !items[slot]?.disabled, ring === 0);
        if (index !== undefined) {
          cancelTransit();
          const target: RadialTarget = { kind: 'slot', ring, index, distance: 0 };
          setGesture((gesture) => ({
            ...gesture,
            hovered: target,
            expansion: submenuLayout === 'arc' ? expansionFor(rings, gesture.expansion, target) : [],
          }));
        }
      } else if (event.key === 'Enter' || event.key === ' ') {
        if (submenuLayout === 'arc' && hovered.kind === 'slot' && isOpenable(item)) {
          // Steps out into the submenu's arc rather than replacing the ring.
          const children = item.items;
          const first = stepSlot(-1, children.length, 1, (slot) => !children[slot]?.disabled, false);
          if (first !== undefined) {
            cancelTransit();
            setGesture((gesture) => ({
              ...gesture,
              expansion: [...gesture.expansion.slice(0, hovered.ring), hovered.index],
              hovered: { kind: 'slot', ring: hovered.ring + 1, index: first, distance: 0 },
            }));
          }
        } else {
          const acts =
            hovered.kind === 'centre' ||
            hovered.kind === 'outside' ||
            (hovered.kind === 'slot' && item !== undefined && !item.disabled);
          if (acts) {
            cancelTransit();
          }
          activate(hovered);
        }
      } else if (event.key === 'Escape' || event.key === 'Backspace') {
        cancelTransit();
        if (hovered.kind === 'slot' && hovered.ring > 0) {
          // Steps back from an arc to the submenu item that opened it, which keeps the arc open.
          const parentRing = hovered.ring - 1;
          setGesture((gesture) => {
            const index = gesture.expansion[parentRing];
            return index === undefined
              ? gesture
              : {
                  ...gesture,
                  expansion: gesture.expansion.slice(0, hovered.ring),
                  hovered: { kind: 'slot', ring: parentRing, index, distance: 0 },
                };
          });
        } else {
          back();
        }
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
    [level, rings, hovered, submenuLayout, setGesture, activate, back, cancelTransit],
  );

  if (!open || !level || typeof document === 'undefined') {
    return null;
  }

  const slots = slotsOf(rings);
  const hoveredSlot =
    hovered.kind === 'slot'
      ? slots.find((slot) => slot.ring === hovered.ring && slot.index === hovered.index)
      : undefined;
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
        aria-activedescendant={hoveredSlot ? `${menuId}-${hoveredSlot.ring}-${hoveredSlot.index}` : undefined}
        data-scope='radial-menu'
        data-part='content'
        data-depth={depth}
        data-layout={submenuLayout}
        className={mx('absolute size-0 outline-none', classNames)}
        style={{ left: level.centre.x, top: level.centre.y }}
        onKeyDown={handleKeyDown}
      >
        <RadialMenuWedges
          rings={rings}
          hovered={hoveredSlot}
          geometry={geometry}
          surface={surface}
          submenuLayout={submenuLayout}
        />
        {children(slots)}
      </div>
    </div>,
    container ?? document.body,
  );
};

RadialMenuContent.displayName = 'RadialMenu.Content';

/** The hue (oklch degrees) each arc level's outline takes beyond the inner ring, in turn: blue, teal, violet, amber. */
const RING_HUES = [250, 180, 300, 70];

const ringHue = (ring: number): number => RING_HUES[(ring - 1) % RING_HUES.length];

/**
 * The outline colour of a ring level: the separator for the inner ring, a hue per arc level beyond it, at a mid
 * lightness that reads on either theme.
 */
const ringOutline = (ring: number): string =>
  ring === 0 ? 'oklch(from var(--color-focus) 0.65 0.12 h)' : `oklch(0.65 0.12 ${ringHue(ring)})`;

/** The highlight of a ring level's pointed-at item: the focus orange on the inner ring, a deeper tone of the arc's hue. */
const ringHighlight = (ring: number): string =>
  ring === 0 ? 'var(--color-focus)' : `oklch(0.55 0.16 ${ringHue(ring)})`;

/** The width (px) of a solid backdrop's outline. */
const OUTLINE = 2;

/** The radius (px) of a submenu item's port on its ring's outline. */
const PORT = 3;

/**
 * The rings' backdrops, with the pointed-at arc slot's disc lit; on the inner ring only the item lights. Every outline
 * is drawn before every fill, so the ring and its arcs read as one shape with one outline round it.
 */
const RadialMenuWedges = ({
  rings,
  hovered,
  geometry,
  surface,
  submenuLayout,
}: {
  rings: RadialRing[];
  hovered?: RadialSlot;
  geometry: RadialMenuGeometry;
  surface: RadialMenuSurface;
  submenuLayout: RadialMenuSubmenuLayout;
}) => {
  const solid = surface === 'solid';
  const band = geometry.band;
  const outer = geometry.radius + band;
  const arcs = rings.slice(1).map((ring, index) => ({
    key: index,
    outline: ringOutline(index + 1),
    d: arcPath(ring.angles[0] ?? 0, ring.angles[ring.angles.length - 1] ?? 0, ring.radius),
  }));
  const origin = { x: 0, y: 0 };
  // A submenu item's port sits on the middle of its ring's outline, in the colour of the ring its submenu opens as.
  const outlineAt = (ring: RadialRing) => ring.radius + band + OUTLINE / 2;
  const ports = rings.flatMap((ring, ringIndex) =>
    ring.items.flatMap((item, index) => {
      const angle = ring.angles[index];
      return item.items && angle !== undefined
        ? [
            {
              key: `${ringIndex}-${index}`,
              ...pointAt(origin, angle, outlineAt(ring)),
              fill: ringOutline(submenuLayout === 'arc' ? ringIndex + 1 : 0),
            },
          ]
        : [];
    }),
  );
  // An open arc is joined to its parent's port across the gap, meeting the arc's inner outline.
  const links = rings.slice(1).flatMap((ring, index) => {
    const parent = rings[index];
    if (!parent || ring.angle === undefined) {
      return [];
    }
    return [
      {
        key: index,
        from: pointAt(origin, ring.angle, outlineAt(parent)),
        to: pointAt(origin, ring.angle, ring.radius - band - OUTLINE / 2),
        stroke: ringOutline(index + 1),
      },
    ];
  });
  // On an arc the lit slot is a disc the band's depth across, matching the arc's rounded ends.
  const litAt =
    hovered && hovered.ring > 0
      ? { ...pointAt({ x: 0, y: 0 }, hovered.angle, hovered.radius), fill: ringHighlight(hovered.ring) }
      : undefined;
  return (
    <svg
      aria-hidden
      className={mx('absolute pointer-events-none overflow-visible', solid && 'drop-shadow-lg')}
      style={{ left: 0, top: 0, width: 1, height: 1 }}
    >
      {solid && (
        <g data-part='outline'>
          <circle r={outer + OUTLINE} stroke='none' style={{ fill: ringOutline(0) }} />
          {arcs.map(({ key, d, outline }) => (
            <path
              key={key}
              d={d}
              fill='none'
              strokeWidth={(band + OUTLINE) * 2}
              strokeLinecap='round'
              style={{ stroke: outline }}
            />
          ))}
        </g>
      )}
      {/* One group, so a translucent backdrop is see-through once, not twice where the ring and an arc meet. */}
      <g
        className={mx(
          'fill-[var(--color-popover-surface)] stroke-[var(--color-popover-surface)]',
          !solid && 'opacity-80',
        )}
        data-part='backdrop'
      >
        <circle r={outer} stroke='none' />
        {/* Each arc is a stroke with round caps, so its ends follow the contours of its end items. */}
        {arcs.map(({ key, d }) => (
          <path key={key} d={d} fill='none' strokeWidth={band * 2} strokeLinecap='round' data-part='arc' />
        ))}
      </g>
      {litAt && (
        <circle
          cx={litAt.x}
          cy={litAt.y}
          r={band}
          className='opacity-25'
          style={{ fill: litAt.fill }}
          data-part='wedge'
        />
      )}
      {links.map(({ key, from, to, stroke }) => (
        <g key={key} style={{ fill: stroke, stroke }} data-part='link'>
          <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={OUTLINE} />
          <circle cx={to.x} cy={to.y} r={PORT} stroke='none' />
        </g>
      ))}
      {ports.map(({ key, x, y, fill }) => (
        <circle key={key} cx={x} cy={y} r={PORT} style={{ fill }} data-part='port' />
      ))}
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
  const { level, rings, hovered, geometry, depth, size } = useRadialMenuContext('RadialMenu.Center');
  if (!level) {
    return null;
  }
  const item = itemAt(rings, hovered);
  const label = item
    ? item.label
    : depth > 1 && hovered.kind === 'centre'
      ? t('radial-menu.back')
      : t('radial-menu.close');
  const diameter = geometry.deadZone * 2;
  return (
    <div
      data-scope='radial-menu'
      data-part='center'
      data-highlighted={hovered.kind === 'centre' ? '' : undefined}
      className={mx(
        'absolute grid place-items-center rounded-full text-center px-1 dx-popup',
        SIZE_STYLES[size].centre,
        'leading-tight',
        'bg-popover-surface data-[highlighted]:text-[var(--color-fg-muted)]',
        classNames,
      )}
      style={{ width: diameter, height: diameter, left: -diameter / 2, top: -diameter / 2, minWidth: 0 }}
    >
      <span className='flex flex-col items-center'>
        {hovered.kind === 'centre' && depth > 1 && <Icon.Icon icon='ph--arrow-u-up-left--regular' size='sm' />}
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

/** One slice's button, on its ring in its slot's direction. */
const RadialMenuItem = ({ slot, classNames }: RadialMenuItemProps) => {
  const { hovered, expansion, rings, menuId, submenuLayout, size } = useRadialMenuContext('RadialMenu.Item');
  const styles = SIZE_STYLES[size];
  const at = pointAt({ x: 0, y: 0 }, slot.angle, slot.radius);
  // A submenu's marker sits on the item's outer edge, the way the stroke continues.
  const highlighted = hovered.kind === 'slot' && hovered.ring === slot.ring && hovered.index === slot.index;
  const expanded = expansion[slot.ring] === slot.index && rings.length > slot.ring + 1;
  // The disc lights in its ring's colour: the focus orange on the inner ring, the arc's hue beyond it.
  const style: CSSProperties & { '--radial-highlight': string } = {
    'left': at.x,
    'top': at.y,
    'transform': 'translate(-50%, -50%)',
    'minWidth': 0,
    '--radial-highlight': ringHighlight(slot.ring),
  };
  const label = slot.item?.label ?? '';
  const icon = slot.item?.icon;
  return (
    <div
      id={`${menuId}-${slot.ring}-${slot.index}`}
      role={slot.item?.checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={slot.item?.checked}
      aria-label={label}
      aria-disabled={slot.item?.disabled || undefined}
      aria-haspopup={slot.item?.items ? 'menu' : undefined}
      aria-expanded={submenuLayout === 'arc' && slot.item?.items ? expanded : undefined}
      data-scope='radial-menu'
      data-part='item'
      data-ring={slot.ring}
      data-highlighted={highlighted ? '' : undefined}
      data-expanded={expanded ? '' : undefined}
      data-checked={slot.item?.checked ? '' : undefined}
      data-disabled={slot.item?.disabled ? '' : undefined}
      data-testid={slot.item?.testId}
      className={mx(
        'absolute grid place-items-center rounded-full dx-popup bg-popover-surface',
        'data-[expanded]:ring-1 data-[expanded]:ring-[var(--radial-highlight)]',
        'data-[checked]:ring-2 data-[checked]:ring-[var(--color-accent-bg)]',
        // A lit disc drops the popup's separator ring, so only its colour shows.
        'data-[highlighted]:bg-[var(--radial-highlight)] data-[highlighted]:text-white data-[highlighted]:shadow-none',
        'data-[disabled]:opacity-50',
        icon ? styles.item : [styles.label, 'whitespace-nowrap'],
        classNames,
      )}
      style={style}
    >
      {icon ? <Icon.Icon icon={icon} size={styles.icon} /> : label}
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
  RadialMenuSize as Size,
  RadialSlot as Slot,
  RadialMenuSubmenuLayout as SubmenuLayout,
  RadialMenuSurface as Surface,
  RadialMenuTriggerProps as TriggerProps,
};
