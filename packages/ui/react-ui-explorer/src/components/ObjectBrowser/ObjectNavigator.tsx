//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import React, {
  type PropsWithChildren,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext } from '@dxos/react-hooks';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  IN_PORT,
  type ObjectNavigatorColumn,
  type ObjectNavigatorItem,
  type ObjectNavigatorLink,
  type ObjectNavigatorSelectEvent,
  type ObjectNavigatorSource,
  type ObjectNavigatorViewMode,
  OUT_PORT,
  centerColumns,
  columnLinks,
  expandedColumns,
  listOwner,
  nodePorts,
  portElementId,
  selectNode,
} from '../../model/index.ts';
import { ListCard } from './ListCard.tsx';
import { NodeCard, type ObjectNavigatorCardMode, type ObjectNavigatorFieldMode } from './NodeCard.tsx';
import { useFlip } from './useFlip.ts';

/** Which way the columns run: left to right, or top to bottom with each column laid out as a row. */
type ObjectNavigatorFlow = 'right' | 'down';

//
// Context
//

type ObjectNavigatorContextValue = {
  source: ObjectNavigatorSource;
  flow: ObjectNavigatorFlow;
  cardMode: ObjectNavigatorCardMode;
  sideCardMode: ObjectNavigatorCardMode;
  fieldMode: ObjectNavigatorFieldMode;
  columns: readonly ObjectNavigatorColumn[];
  highlight?: ReadonlySet<string>;
  onSelect: (event: ObjectNavigatorSelectEvent) => void;
  onOpen?: (nodeId: string) => void;
};

const [ObjectNavigatorProvider, useObjectNavigatorContext] =
  createContext<ObjectNavigatorContextValue>('ObjectNavigator.Root');

//
// Root
//

type ObjectNavigatorRootProps = PropsWithChildren<{
  source: ObjectNavigatorSource;
  /** Ids focused when the viewer mounts. */
  defaultFocus: readonly string[];
  /** Re-centers on these ids whenever they change (e.g. an object picked from a search). */
  focus?: readonly string[];
  /** Objects matching the current search; cards for the rest are greyed out. Unset when nothing is being searched. */
  highlight?: ReadonlySet<string>;
  mode?: ObjectNavigatorViewMode;
  /** Opens every column of neighbors around the focus instead of one on each side, so a whole graph shows at once. */
  expanded?: boolean;
  /** `down` suits a narrow pane, such as a companion, where a chain would otherwise scroll sideways. */
  flow?: ObjectNavigatorFlow;
  /** How cards in the focus column render. */
  cardMode?: ObjectNavigatorCardMode;
  /** How cards in the other columns render; `full` suits a chain whose every card carries the numbers to read. */
  sideCardMode?: ObjectNavigatorCardMode;
  /** Which fields full cards show. */
  fieldMode?: ObjectNavigatorFieldMode;
  /** Called with the nodes chosen by the last click (the focus set in `center` mode). */
  onFocusChange?: (ids: readonly string[]) => void;
  /** Called from the open button of a node that has an `openLabel`. */
  onOpen?: (nodeId: string) => void;
}>;

/** Holds the columns and applies clicks to them; renders no element. */
const ObjectNavigatorRoot = ({
  children,
  source,
  defaultFocus,
  focus,
  highlight,
  mode = 'center',
  expanded = false,
  flow = 'right',
  cardMode = 'compact',
  sideCardMode = 'compact',
  fieldMode = 'all',
  onFocusChange,
  onOpen,
}: ObjectNavigatorRootProps) => {
  const layout = useCallback(
    (ids: readonly string[]) => (expanded ? expandedColumns(source, ids) : centerColumns(source, ids)),
    [source, expanded],
  );
  const [columns, setColumns] = useState<readonly ObjectNavigatorColumn[]>(() => layout(defaultFocus));
  const lastSelected = useRef<readonly string[]>(defaultFocus);

  // A new source re-centers in either mode, since the old columns hold its predecessor's neighbors; switching to
  // `center` re-centers on the last chosen nodes, and switching to `expand` keeps the columns as they are.
  const previous = useRef({ source, mode, expanded });
  useEffect(() => {
    const sourceChanged = previous.current.source !== source;
    const modeChanged = previous.current.mode !== mode;
    const expandedChanged = previous.current.expanded !== expanded;
    previous.current = { source, mode, expanded };
    if (sourceChanged || expandedChanged || (modeChanged && mode === 'center')) {
      setColumns(layout(lastSelected.current));
    }
  }, [source, mode, expanded]);

  const focusKey = focus && JSON.stringify(focus);
  const focusMounted = useRef(false);
  useEffect(() => {
    if (!focusMounted.current) {
      focusMounted.current = true;
      return;
    }
    if (focus && focus.length > 0) {
      lastSelected.current = focus;
      setColumns(layout(focus));
    }
    // Keyed on the ids, not the array, so a caller need not memoize it.
  }, [focusKey]);

  const handleSelect = useCallback(
    (event: ObjectNavigatorSelectEvent) => {
      const selected = selectNode(source, columns, mode, event);
      // A click that re-centers (any click in center mode, a focus card in either) keeps an expanded view expanded.
      const recentered =
        mode === 'center' || columns.find((column) => column.key === event.columnKey)?.role === 'focus';
      const focusColumn = recentered ? selected.find((column) => column.role === 'focus') : undefined;
      const next = expanded && focusColumn ? expandedColumns(source, focusColumn.selected) : selected;
      const chosen =
        mode === 'center'
          ? next.find((column) => column.role === 'focus')
          : next.find((column) => column.key === event.columnKey);
      setColumns(next);
      if (chosen && chosen.selected.length > 0) {
        lastSelected.current = chosen.selected;
        onFocusChange?.(chosen.selected);
      }
    },
    [source, columns, mode, expanded, onFocusChange],
  );

  return (
    <ObjectNavigatorProvider
      source={source}
      flow={flow}
      cardMode={cardMode}
      sideCardMode={sideCardMode}
      fieldMode={fieldMode}
      columns={columns}
      highlight={highlight}
      onSelect={handleSelect}
      onOpen={onOpen}
    >
      {children}
    </ObjectNavigatorProvider>
  );
};

ObjectNavigatorRoot.displayName = 'ObjectNavigator.Root';

//
// Viewport
//

type ObjectNavigatorViewportProps = {};

type LinkPoint = { key: string; x: number; y: number };

type LinkPath = { key: string; d: string; active: boolean; dashed: boolean; points: LinkPoint[] };

/** Radius of the dot drawn at each port a link uses. */
const PORT_RADIUS = 3;

/** Vertical spacing between distinct ports that share one element (relation ports on a header). */
const PORT_SPACING = 8;

/** How far right of the card merged starts join before running on to their target. */
const MERGE_OFFSET = 20;

/** Highlights fade rather than snap, so a hover sweeping across cards reads as one motion. */
const HIGHLIGHT_TRANSITION =
  'transition-[stroke,stroke-width,fill] duration-200 ease-out motion-reduce:transition-none';

/** Space between columns that the link curves run through. */
const COLUMN_GAP = 'gap-x-24';

/** Space between rows when the columns flow down; links there run straight or nearly so, so need less. */
const ROW_GAP = 'gap-y-12';

/**
 * Scrolls the columns on both axes and draws the links behind the cards.
 * Links are measured from the registered card and row elements, so they follow wrapping text and resizing.
 */
const ObjectNavigatorViewport = Util.composable<HTMLDivElement, ObjectNavigatorViewportProps>((props, forwardedRef) => {
  const { className, ...rest } = Util.composableProps(props);
  const { columns, flow } = useObjectNavigatorContext('ObjectNavigator.Viewport');
  const links = useMemo(() => columnLinks(columns), [columns]);
  const { contentRef, svgRef, dotsRef, refFor, paths, track } = useLinkPaths(links, flow);
  useRevealNewColumns(contentRef, columns);
  useCenterFocus(contentRef, columns, flow);

  const reducedMotion = Util.useReducedMotion();
  useFlip({
    contentRef,
    trigger: columns,
    enabled: !reducedMotion && !Util.animationsDisabled(),
    onTransition: track,
  });

  return (
    <ScrollArea.Root {...rest} orientation='all' classNames={className} ref={forwardedRef}>
      <ScrollArea.Viewport>
        <Layout.Flex
          column={flow === 'down'}
          classNames={mx(
            'relative min-h-full min-w-full w-max',
            flow === 'down' ? ['items-center px-4 py-4', ROW_GAP] : ['justify-center-safe px-8 py-4', COLUMN_GAP],
          )}
          ref={contentRef}
        >
          <svg className='group/links absolute inset-0 dx-fill pointer-events-none' aria-hidden ref={svgRef}>
            {paths.map((path) => (
              <path
                key={path.key}
                data-key={path.key}
                d={path.d}
                fill='none'
                strokeWidth={path.active ? 2 : 1.25}
                strokeDasharray={path.dashed ? '4 3' : undefined}
                className={mx(
                  path.active ? 'stroke-accent-text' : 'stroke-separator',
                  'data-[hover]:stroke-accent-text data-[hover]:[stroke-width:2]',
                  'group-data-[moving]/links:stroke-separator group-data-[moving]/links:[stroke-width:1.25]',
                  HIGHLIGHT_TRANSITION,
                )}
              />
            ))}
          </svg>
          {columns.map((column) => (
            <ObjectNavigatorColumnView key={column.key} column={column} refFor={refFor} />
          ))}
          {/* Painted after the columns, so the port dots sit on top of the card edges. */}
          <svg className='group/links absolute inset-0 dx-fill pointer-events-none' aria-hidden ref={dotsRef}>
            {paths.map((path) =>
              path.points.map((point) => (
                <circle
                  key={point.key}
                  data-key={point.key}
                  data-link={path.key}
                  cx={point.x}
                  cy={point.y}
                  r={PORT_RADIUS}
                  className={mx(
                    path.active ? 'fill-accent-text' : 'fill-separator',
                    'data-[hover]:fill-accent-text group-data-[moving]/links:fill-separator',
                    HIGHLIGHT_TRANSITION,
                  )}
                />
              )),
            )}
          </svg>
        </Layout.Flex>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
});

ObjectNavigatorViewport.displayName = 'ObjectNavigator.Viewport';

//
// Column (internal)
//

type RefFor = (...ids: string[]) => (element: HTMLElement | null) => void;

const ObjectNavigatorColumnView = ({ column, refFor }: { column: ObjectNavigatorColumn; refFor: RefFor }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { flow } = useObjectNavigatorContext('ObjectNavigator.Column');
  return (
    <Layout.Flex
      column={flow === 'right'}
      gap='sm'
      // Flowing down, a column is a row, so its cards take the width a column would have given them.
      classNames={mx(
        'relative shrink-0 justify-center-safe',
        flow === 'right' ? 'w-72' : '[&>[data-navigator-item]]:w-72 [&>[data-navigator-item]]:shrink-0',
      )}
      role='group'
      aria-label={t(`${column.role}.label`)}
      data-column-key={column.key}
      data-role={column.role}
    >
      {column.items.map((item) => (
        <ObjectNavigatorItemView key={item.key} column={column} item={item} refFor={refFor} />
      ))}
    </Layout.Flex>
  );
};

const ObjectNavigatorItemView = ({
  column,
  item,
  refFor,
}: {
  column: ObjectNavigatorColumn;
  item: ObjectNavigatorItem;
  refFor: RefFor;
}) => {
  const { source, cardMode, sideCardMode, fieldMode, columns, highlight, onSelect, onOpen } =
    useObjectNavigatorContext('ObjectNavigator.Item');

  if (item.type === 'list') {
    const nodes = item.group.nodes.flatMap((id) => source.getNode(id) ?? []);
    const owner = listOwner(item.key);
    return (
      <ListCard
        group={item.group}
        nodes={nodes}
        selected={column.selected}
        highlight={highlight}
        onSelect={(nodeId, { additive }) => onSelect({ columnKey: column.key, nodeId, additive })}
        headerRef={refFor(portElementId(column.key, owner, IN_PORT), portElementId(column.key, owner, OUT_PORT))}
        rowRef={(nodeId) =>
          refFor(portElementId(column.key, nodeId, IN_PORT), portElementId(column.key, nodeId, OUT_PORT))
        }
        data-navigator-item=''
        data-flip-id={`list:${item.anchor.nodeId}:${item.group.key}`}
      />
    );
  }

  const node = source.getNode(item.nodeId);
  if (!node) {
    return null;
  }

  const mode = column.role === 'focus' ? cardMode : sideCardMode;
  const { fields, relations } = mode === 'full' ? nodePorts(source, node.id) : { fields: [], relations: [] };
  return (
    <NodeCard
      node={node}
      mode={mode}
      fieldMode={fieldMode}
      fields={fields}
      relations={relations}
      selected={column.selected.includes(node.id)}
      dimmed={highlight !== undefined && !highlight.has(node.id)}
      portRef={(ports) => refFor(...ports.map((port) => portElementId(column.key, node.id, port)))}
      onSelect={({ additive }) => onSelect({ columnKey: column.key, nodeId: node.id, additive })}
      onOpen={onOpen && (() => onOpen(node.id))}
      onSelectField={(field) => {
        // A field's targets are this card's descendants, in the next column.
        const next = columns[columns.indexOf(column) + 1];
        const [first] = field.nodes;
        if (next && first !== undefined) {
          onSelect({ columnKey: next.key, nodeId: first, nodeIds: field.nodes });
        }
      }}
      data-navigator-item=''
      data-flip-id={node.id}
    />
  );
};

//
// Hooks (internal)
//

/**
 * Tracks registered elements and turns links into SVG paths in the content element's coordinates.
 * Measures again whenever a registered element or the content resizes; scrolling needs no remeasure because the SVG
 * scrolls with the cards.
 */
const useLinkPaths = (links: readonly ObjectNavigatorLink[], flow: ObjectNavigatorFlow) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dotsRef = useRef<SVGSVGElement>(null);
  /** The cards each link touches, so hovering a card can highlight its links. */
  const linkCards = useRef(new Map<string, readonly Element[]>());
  const hovered = useRef<Element | null>(null);
  /** Set while cards animate; links then draw plain, neither hovered nor active, until they settle. */
  const moving = useRef(false);
  const elements = useRef(new Map<string, HTMLElement>());
  const callbacks = useRef(new Map<string, (element: HTMLElement | null) => void>());
  const [paths, setPaths] = useState<LinkPath[]>([]);

  const applyHover = useCallback(() => {
    const card = moving.current ? null : hovered.current;
    for (const svg of [svgRef.current, dotsRef.current]) {
      svg?.toggleAttribute('data-moving', moving.current);
    }
    const lit = (key: string | null) => !!card && !!key && !!linkCards.current.get(key)?.includes(card);
    svgRef.current?.querySelectorAll('path[data-key]').forEach((path) => {
      path.toggleAttribute('data-hover', lit(path.getAttribute('data-key')));
    });
    dotsRef.current?.querySelectorAll('circle[data-link]').forEach((circle) => {
      circle.toggleAttribute('data-hover', lit(circle.getAttribute('data-link')));
    });
  }, []);

  /** Measures every link; `commit` also renders them, which a per-frame update during a transition skips. */
  const measure = useCallback(
    (commit = true) => {
      const content = contentRef.current;
      if (!content) {
        return;
      }

      const origin = content.getBoundingClientRect();
      const find = (candidates: readonly string[]) => {
        for (const id of candidates) {
          const element = elements.current.get(id);
          if (element) {
            return { id, element };
          }
        }
      };

      // Distinct ports registered on one element (relation ports on a header) stack around its middle.
      const resolved = links.map((link) => {
        const starts = new Map<string, HTMLElement>();
        for (const candidates of link.starts) {
          const start = find(candidates);
          if (start) {
            starts.set(start.id, start.element);
          }
        }
        return { link, starts: [...starts], end: find(link.end) };
      });
      const sharing = new Map<HTMLElement, string[]>();
      for (const { starts } of resolved) {
        for (const [id, element] of starts) {
          const ids = sharing.get(element) ?? [];
          if (!ids.includes(id)) {
            sharing.set(element, [...ids, id]);
          }
        }
      }

      // A port sits on the card's edge, level with the element it belongs to (a header, a field, a list row).
      // Flowing down, every port of a card sits on its top or bottom edge, since the rows have no side to face.
      const point = (element: HTMLElement, side: 'in' | 'out', id?: string) => {
        const card = (element.closest('[data-navigator-item]') ?? element).getBoundingClientRect();
        const rect = element.getBoundingClientRect();
        const ids = id ? (sharing.get(element) ?? []) : [];
        const offset = ids.length > 1 ? (ids.indexOf(id ?? '') - (ids.length - 1) / 2) * PORT_SPACING : 0;
        if (flow === 'down') {
          return {
            x: card.left + card.width / 2 + offset - origin.left,
            y: (side === 'out' ? card.bottom : card.top) - origin.top,
          };
        }
        return {
          x: (side === 'out' ? card.right : card.left) - origin.left,
          y: rect.top + rect.height / 2 + offset - origin.top,
        };
      };

      const curve = (x1: number, y1: number, x2: number, y2: number) => {
        if (flow === 'down') {
          const dy = (y2 - y1) / 2;
          return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
        }
        const dx = (x2 - x1) / 2;
        return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      };

      const next: LinkPath[] = [];
      const cards = new Map<string, readonly Element[]>();
      const cardOf = (element: HTMLElement) => element.closest('[data-navigator-item]') ?? element;
      for (const { link, starts, end } of resolved) {
        if (!end || starts.length === 0) {
          continue;
        }
        cards.set(link.key, [cardOf(end.element), ...starts.map(([, element]) => cardOf(element))]);

        const target = point(end.element, 'in');
        const sources = starts.map(([id, element]) => point(element, 'out', id));
        let d: string;
        if (sources.length === 1) {
          d = curve(sources[0].x, sources[0].y, target.x, target.y);
        } else {
          // Merged edges leave their own ports and join just outside the card, then run on as one link.
          const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
          const xs = sources.map((source) => source.x);
          const ys = sources.map((source) => source.y);
          const [jx, jy] =
            flow === 'down' ? [mean(xs), Math.max(...ys) + MERGE_OFFSET] : [Math.max(...xs) + MERGE_OFFSET, mean(ys)];
          d = [...sources.map((source) => curve(source.x, source.y, jx, jy)), curve(jx, jy, target.x, target.y)].join(
            ' ',
          );
        }

        next.push({
          key: link.key,
          d,
          active: link.active,
          dashed: link.kind === 'relation',
          points: [
            ...sources.map((source, index) => ({ key: `${link.key}|start|${index}`, ...source })),
            { key: `${link.key}|end`, ...target },
          ],
        });
      }

      // Active links paint last so they sit above the others where curves cross.
      next.sort((a, b) => Number(a.active) - Number(b.active));
      // Written to the DOM now as well, because a resize is measured before paint and a React render would land a frame late.
      for (const path of next) {
        svgRef.current?.querySelector(`path[data-key="${CSS.escape(path.key)}"]`)?.setAttribute('d', path.d);
        for (const point of path.points) {
          const circle = dotsRef.current?.querySelector(`circle[data-key="${CSS.escape(point.key)}"]`);
          circle?.setAttribute('cx', String(point.x));
          circle?.setAttribute('cy', String(point.y));
        }
      }
      linkCards.current = cards;
      applyHover();
      if (commit) {
        setPaths(next);
      }
    },
    [links, flow, applyHover],
  );

  const measureRef = useRef(measure);
  measureRef.current = measure;
  const frame = useRef<number>(undefined);
  const schedule = useCallback(() => {
    if (frame.current === undefined) {
      frame.current = requestAnimationFrame(() => {
        frame.current = undefined;
        measureRef.current();
      });
    }
  }, []);

  // Created per mount, so a StrictMode remount re-observes every element registered before the cleanup ran.
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const instance = new ResizeObserver(() => measureRef.current());
    observer.current = instance;
    if (contentRef.current) {
      instance.observe(contentRef.current);
    }
    for (const element of new Set(elements.current.values())) {
      instance.observe(element);
    }
    schedule();
    return () => {
      instance.disconnect();
      observer.current = null;
      if (frame.current !== undefined) {
        cancelAnimationFrame(frame.current);
        frame.current = undefined;
      }
    };
  }, [schedule]);

  useLayoutEffect(() => measure(), [measure]);
  // Hover attributes are written to the DOM, so re-apply them to the elements a render creates.
  useLayoutEffect(() => applyHover(), [paths, applyHover]);

  // While cards animate, links are measured every frame from the cards' animated boxes, so they move with them.
  const tracking = useRef<number>(undefined);
  const track = useCallback(
    (running: boolean) => {
      if (tracking.current !== undefined) {
        cancelAnimationFrame(tracking.current);
        tracking.current = undefined;
      }
      moving.current = running;
      if (running) {
        applyHover();
        const step = () => {
          measureRef.current(false);
          tracking.current = requestAnimationFrame(step);
        };
        tracking.current = requestAnimationFrame(step);
      } else {
        measureRef.current();
      }
    },
    [applyHover],
  );
  useEffect(() => () => track(false), [track]);

  // Hovering a card highlights its links and ports; listened natively since the layout primitive takes no handlers.
  useEffect(() => {
    const content = contentRef.current;
    if (!content) {
      return;
    }
    const handlePointerOver = (event: PointerEvent) => {
      const card = event.target instanceof Element ? event.target.closest('[data-navigator-item]') : null;
      if (card !== hovered.current) {
        hovered.current = card;
        applyHover();
      }
    };
    const handlePointerLeave = () => {
      hovered.current = null;
      applyHover();
    };
    content.addEventListener('pointerover', handlePointerOver);
    content.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      content.removeEventListener('pointerover', handlePointerOver);
      content.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [applyHover]);

  /** A stable ref callback that registers the element under every given id. */
  const refFor = useCallback<RefFor>(
    (...ids) => {
      const key = ids.join(' ');
      let callback = callbacks.current.get(key);
      if (!callback) {
        let current: HTMLElement | null = null;
        callback = (element) => {
          if (current) {
            observer.current?.unobserve(current);
            for (const id of ids) {
              if (elements.current.get(id) === current) {
                elements.current.delete(id);
              }
            }
          }
          current = element;
          if (element) {
            observer.current?.observe(element);
            for (const id of ids) {
              elements.current.set(id, element);
            }
          }
          schedule();
        };
        callbacks.current.set(key, callback);
      }
      return callback;
    },
    [schedule],
  );

  return { contentRef, svgRef, dotsRef, refFor, paths, track };
};

/** Scrolls the first column that was not there before into view, so an expansion is never off screen. */
const useRevealNewColumns = (
  contentRef: React.RefObject<HTMLDivElement | null>,
  columns: readonly ObjectNavigatorColumn[],
) => {
  const previous = useRef<Set<string>>(new Set(columns.map((column) => column.key)));
  useEffect(() => {
    const added = columns.find((column) => !previous.current.has(column.key));
    previous.current = new Set(columns.map((column) => column.key));
    if (added) {
      contentRef.current
        ?.querySelector(`[data-column-key="${CSS.escape(added.key)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [columns]);
};

/**
 * Flowing down, a row of neighbors may be wider than the pane, and the focus sits at the middle of the widest; this
 * scrolls sideways to the focus when it changes, so a narrow pane never opens on a card that is cut off.
 */
const useCenterFocus = (
  contentRef: React.RefObject<HTMLDivElement | null>,
  columns: readonly ObjectNavigatorColumn[],
  flow: ObjectNavigatorFlow,
) => {
  // Every focus column has the same key, so the cards in it say when the focus has moved.
  const focusKey = columns
    .find((column) => column.role === 'focus')
    ?.items.map((item) => item.key)
    .join();
  useLayoutEffect(() => {
    const content = contentRef.current;
    const scroller = content?.parentElement;
    const row = content?.querySelector('[data-role="focus"]');
    if (flow !== 'down' || !scroller || !row) {
      return;
    }
    const pane = scroller.getBoundingClientRect();
    const focus = row.getBoundingClientRect();
    scroller.scrollLeft += focus.left + focus.width / 2 - (pane.left + pane.width / 2);
  }, [focusKey, flow]);
};

export { ObjectNavigatorRoot as Root, ObjectNavigatorViewport as Viewport };

export type {
  ObjectNavigatorFlow as Flow,
  ObjectNavigatorRootProps as RootProps,
  ObjectNavigatorViewportProps as ViewportProps,
};
