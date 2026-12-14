//
// Copyright 2026 DXOS.org
//

//
// Overlay in scene coordinates (§7 layer 3): selection outlines, resize handles, ports, link end and
// control points, the marquee and the link rubber band. Sizes are divided by zoom because the parent
// transform scales the SVG.
//

import React, { memo } from 'react';

import {
  type Bounds,
  type ElementId,
  type Endpoint,
  type Link,
  type LinkId,
  type Node,
  type Point,
  type Port,
  endpointNode,
  isPointEndpoint,
  isPolylineNode,
  isShapeNode,
  linkPath,
} from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import {
  type BendHandle,
  type ControlPointRef,
  type Drag,
  type Editing,
  type Handle,
  type LinkEnd,
  isMoving,
} from '../../engine/index.ts';
import { type Capabilities, type NodeRegistry, type RenderList2D, nodeDef } from '../../model/index.ts';
import {
  type LatticeSpec,
  VERTEX_SNAP_PX,
  type VertexShape,
  boundsFromPoints,
  curvePath,
  fitHulls,
  handlePoint,
  hasVertices,
  hullRing,
  linkGeometry,
  nodeBounds,
  nodePorts,
  oppositeSide,
  polylineBends,
  polylineMidpoints,
  polylinePath,
  polylineVertices,
  portPoint,
  shapeNodeHandles,
  smoothBends,
  viewLinkGeometry,
} from '../../utils/index.ts';
import { Marquee } from './Marquee.tsx';

const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const cursorFor = (handle: Handle) =>
  ({ n: 'ns', s: 'ns', e: 'ew', w: 'ew', ne: 'nesw', sw: 'nesw', nw: 'nwse', se: 'nwse' })[handle] + '-resize';

export type ControlFrameProps = {
  scene: RenderList2D;
  registry: NodeRegistry;
  /** What the view may do: no handle is drawn for a gesture that could not apply. */
  capabilities: Capabilities;
  selection: ReadonlySet<ElementId>;
  hover?: ElementId;
  /** The link under the pointer: it shows its end handles, as a selected link does. */
  hoveredLink?: LinkId;
  /** The pointer entered or left a hovered link's handles, which keeps the link hovered while on them. */
  onLinkHover?: (id: LinkId | undefined) => void;
  selectedPoint?: ControlPointRef;
  zoom: number;
  drag?: Drag;
  /** The bounds a create gesture in flight would land, drawn as a provisional frame. */
  createFrame?: Bounds;
  /** Where the nodes of a move in flight will land, drawn under them as they follow the pointer. */
  landing?: readonly Bounds[];
  /** The hull a move in flight will put nodes into: its border, as it will be fitted, is outlined. */
  dropHull?: string;
  /** The scene as the move in flight will land it, which `dropHull`'s border is fitted to. */
  landed?: RenderList2D;
  /** The gesture in flight would be refused (an overlap on the lattice): its outlines turn red. */
  blocked?: boolean;
  /** The scene's lattice, so a selected smart link's handles sit on its gutter route. */
  lattice?: LatticeSpec;
  /** The drawing's minor grid cell in scene px, which a link's elbows are sized by; unset, the default grid's. */
  grid?: number;
  onHandlePointerDown?: (node: Node, handle: Handle, event: React.PointerEvent) => void;
  onPortPointerDown?: (node: Node, port: Port, event: React.PointerEvent) => void;
  onEndPointerDown?: (link: Link, end: LinkEnd, event: React.PointerEvent) => void;
  onPointPointerDown?: (link: Link, index: number, event: React.PointerEvent) => void;
  /** `index` is where in the link's points a control point at `point` would be inserted. */
  onMidpointPointerDown?: (link: Link, index: number, point: Point, event: React.PointerEvent) => void;
  onPointContextMenu?: (link: Link, index: number, event: React.MouseEvent) => void;
  onEndContextMenu?: (link: Link, end: LinkEnd, event: React.MouseEvent) => void;
  /** The node in vertex edit mode: its vertices are drawn to drag, and its resize handles are not. */
  vertexEditing?: Extract<Editing, { kind: 'vertices' }>;
  onVertexPointerDown?: (node: Node, index: number, event: React.PointerEvent) => void;
  /** A press on an adjust handle of a parametric shape, which sets the parameter `param` names. */
  onParamPointerDown?: (node: Node, param: string, event: React.PointerEvent) => void;
  /** `index` is where in the node's vertices one inserted at `point` would go. */
  onVertexMidpointPointerDown?: (node: Node, index: number, point: Point, event: React.PointerEvent) => void;
  /** `segment` is the bent segment whose control was pressed, and `handle` which of its controls. */
  onBendPointerDown?: (node: Node, segment: number, handle: BendHandle, event: React.PointerEvent) => void;
};

/** The midpoint of every span of a spline's polyline, each with the index a control point there takes. */
const midpoints = (source: Point, points: readonly Point[], target: Point) => {
  const vertices = [source, ...points, target];
  return vertices.slice(1).map((vertex, index) => ({
    index,
    point: { x: (vertices[index].x + vertex.x) / 2, y: (vertices[index].y + vertex.y) / 2 },
  }));
};

/** A port's radius on screen, in px. */
const PORT_RADIUS = 5;

/** A resize handle's side on screen, in px. */
const HANDLE_SIZE = 8;

/** An adjust handle's radius in screen px: a dot, larger than a port, so it is not taken for one. */
const SHAPE_HANDLE_RADIUS = 5.5;

/**
 * Whether a frame has room for its resize handles at `zoom`: three to a side, a handle's width apart. On a shape
 * drawn smaller than that they touch or overlap, hide the shape and cannot be told apart to grab, so none is drawn;
 * the shape still moves, and resizes once it is zoomed in on.
 */
export const handlesFit = (bounds: Bounds, zoom: number): boolean =>
  Math.min(bounds.width, bounds.height) * zoom >= HANDLE_SIZE * 5;

export const ControlFrame = memo(
  ({
    scene,
    registry,
    capabilities,
    selection,
    hover,
    hoveredLink,
    onLinkHover,
    selectedPoint,
    zoom,
    drag,
    createFrame,
    landing,
    dropHull,
    landed,
    blocked,
    lattice,
    grid,
    onHandlePointerDown,
    onPortPointerDown,
    onEndPointerDown,
    onPointPointerDown,
    onMidpointPointerDown,
    onPointContextMenu,
    onEndContextMenu,
    vertexEditing,
    onVertexPointerDown,
    onParamPointerDown,
    onVertexMidpointPointerDown,
    onBendPointerDown,
  }: ControlFrameProps) => {
    const unit = 1 / Math.max(zoom, 0.05);
    const handleSize = HANDLE_SIZE * unit;
    // A port is a control, as a handle is: the same size on screen at any zoom, so it never covers a zoomed-in shape.
    const portRadius = PORT_RADIUS * unit;
    const portStroke = unit;
    const midpointRadius = 4 * unit;
    // A move in flight shows the shapes themselves: no outlines or handles, just where they will land.
    const chrome = isMoving(drag) ? [] : [...selection];
    const dropRing = dropHull ? hullRing(fitHulls(landed ?? scene, lattice, grid).nodes[dropHull]) : undefined;
    const selectedNodes = chrome.map((id) => scene.nodes[id]).filter((node) => node !== undefined);
    const selectedLinks = chrome.map((id) => scene.links[id]).filter((link) => link !== undefined);
    const linkUnder = hoveredLink && !selection.has(hoveredLink) ? scene.links[hoveredLink] : undefined;
    // A hovered link shows the handles of a selected one; only its ends, its control points stay a selection's.
    const lanes =
      lattice && (selectedLinks.length > 0 || linkUnder !== undefined)
        ? new Map(
            viewLinkGeometry(scene, registry, Object.values(scene.links), lattice, grid).map((geometry) => [
              geometry.link.id,
              geometry,
            ]),
          )
        : undefined;
    const single = selectedNodes.length === 1 ? selectedNodes[0] : undefined;
    // A node locked while its vertices are edited keeps no handles, so nothing can still move them.
    const editedNode = vertexEditing && capabilities.update ? scene.nodes[vertexEditing.id] : undefined;
    const edited = editedNode?.locked ? undefined : editedNode;
    // Only the node under the pointer: every node's ports at once is a field of dots that hides the
    // diagram the user is drawing, and a link can start from a body now, so they are a refinement
    // rather than the only way in.
    const portNodes = new Set<Node>();
    const hovered = hover ? scene.nodes[hover] : undefined;
    // A selected node shows its handles instead: ports on the same frame crowd them and the label. While anything is
    // selected, another node's ports would read as part of the selection, so hover shows them only with none.
    if (hovered && capabilities.link && selection.size === 0) {
      portNodes.add(hovered);
    }
    // Pointer capture during a link drag suppresses hover, so the drop target shows its ports itself.
    const dropNode = (drag?.kind === 'link' || drag?.kind === 'end') && drag.target && endpointNode(drag.target);
    const dropTarget = dropNode ? scene.nodes[dropNode] : undefined;
    if (dropTarget) {
      portNodes.add(dropTarget);
    }
    // The end a link drag holds still shows its ports too, a new link's source as an existing link's far end.
    const draggedLink = drag?.kind === 'end' ? scene.links[drag.id] : undefined;
    const fixedEnd =
      drag?.kind === 'link'
        ? drag.source
        : draggedLink && drag?.kind === 'end'
          ? drag.end === 'source'
            ? draggedLink.target
            : draggedLink.source
          : undefined;
    const fixedNode = fixedEnd && endpointNode(fixedEnd);
    const anchor = fixedNode ? scene.nodes[fixedNode] : undefined;
    if (anchor) {
      portNodes.add(anchor);
    }
    const marquee = drag?.kind === 'marquee' ? boundsFromPoints(drag.from, drag.to) : undefined;
    // The layer draws every provisional link that will land (over a target, or free-ended); the band is only
    // a port drag over free space, where dropping would create a node rather than a free end.
    const band =
      drag?.kind === 'link' && !drag.target && !isPointEndpoint(drag.source)
        ? { from: { point: drag.from, side: drag.fromSide }, to: drag.to }
        : undefined;

    /** A link's end handles, and a selected spline's control points; a hovered link shows only its ends. */
    const linkHandles = (link: Link, hoverOnly: boolean) => {
      // On a lattice the handles sit on the link's lane, which depends on the links around it.
      const geometry = capabilities.update
        ? (lanes?.get(link.id) ?? linkGeometry(scene, registry, link, lattice, grid))
        : undefined;
      if (!geometry) {
        return null;
      }
      const spline = linkPath(link) === 'spline';
      const points = spline ? (drag?.kind === 'point' && drag.id === link.id ? drag.points : (link.points ?? [])) : [];
      const ends: [LinkEnd, Point][] = [
        ['source', geometry.source.point],
        ['target', geometry.target.point],
      ];
      return (
        <g key={link.id}>
          {ends.map(([end, point]) => (
            <circle
              key={end}
              cx={point.x}
              cy={point.y}
              r={portRadius}
              className={mx(
                'stroke-focus pointer-events-auto cursor-move hover:fill-focus',
                drag?.kind === 'end' && drag.id === link.id && drag.end === end ? 'fill-focus' : 'fill-base-surface',
              )}
              strokeWidth={portStroke}
              onPointerDown={(event) => onEndPointerDown?.(link, end, event)}
              onContextMenu={(event) => onEndContextMenu?.(link, end, event)}
              data-link-end={end}
              onPointerEnter={hoverOnly ? () => onLinkHover?.(link.id) : undefined}
              onPointerLeave={hoverOnly ? () => onLinkHover?.(undefined) : undefined}
            />
          ))}
          {/* Midpoints first, so a control point wins wherever the two land on each other. */}
          {!hoverOnly &&
            spline &&
            midpoints(geometry.source.point, points, geometry.target.point).map(({ index, point }) => (
              <circle
                key={`midpoint-${index}`}
                cx={point.x}
                cy={point.y}
                r={midpointRadius}
                className='fill-focus/40 pointer-events-auto cursor-copy hover:fill-focus'
                onPointerDown={(event) => onMidpointPointerDown?.(link, index, point, event)}
              />
            ))}
          {spline &&
            points.map((point, index) => (
              <rect
                key={index}
                x={point.x - handleSize / 2}
                y={point.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                transform={`rotate(45 ${point.x} ${point.y})`}
                className={mx(
                  'stroke-focus pointer-events-auto cursor-move hover:fill-focus',
                  selectedPoint?.link === link.id && selectedPoint.index === index ? 'fill-focus' : 'fill-base-surface',
                )}
                strokeWidth={unit}
                onPointerDown={(event) => onPointPointerDown?.(link, index, event)}
                onContextMenu={(event) => onPointContextMenu?.(link, index, event)}
              />
            ))}
        </g>
      );
    };

    return (
      <svg className='absolute overflow-visible pointer-events-none' width={1} height={1}>
        {selectedNodes.map((node) => {
          const bounds = nodeBounds(node);
          return (
            <rect
              key={node.id}
              x={bounds.x}
              y={bounds.y}
              width={bounds.width}
              height={bounds.height}
              className={mx('fill-none', blocked ? 'stroke-error-border' : 'stroke-focus')}
              strokeWidth={unit}
              data-blocked={blocked || undefined}
              data-selected-id={node.id}
            />
          );
        })}
        {[...portNodes].map((node) => {
          const bounds = nodeBounds(node);
          return nodePorts(registry, node, grid).map((port) => {
            const point = portPoint(bounds, port);
            // Filled while it is an end of the drag in progress: the source, or the port it would drop on.
            const isEnd = (end: Endpoint | undefined) =>
              end !== undefined && !isPointEndpoint(end) && end.node === node.id && end.port === port.id;
            const active = isEnd(fixedEnd) || ((drag?.kind === 'link' || drag?.kind === 'end') && isEnd(drag.target));
            return (
              <circle
                key={`${node.id}/${port.id}`}
                cx={point.x}
                cy={point.y}
                r={portRadius}
                className={mx(
                  'stroke-focus pointer-events-auto cursor-crosshair hover:fill-focus',
                  active ? 'fill-focus' : 'fill-base-surface',
                )}
                strokeWidth={portStroke}
                onPointerDown={(event) => onPortPointerDown?.(node, port, event)}
              />
            );
          });
        })}
        {/* A hovered link's ends go under a node's handles, so a resize handle on the same point still wins. */}
        {linkUnder && linkHandles(linkUnder, true)}
        {/* Handles after the ports so a handle wins where a port sits on the same point (a side centre). */}
        {single &&
          single.id !== edited?.id &&
          capabilities.resize &&
          nodeDef(registry, single)?.resizable &&
          !single.locked &&
          handlesFit(nodeBounds(single), zoom) && (
            <g>
              {HANDLES.map((handle) => {
                const point = handlePoint(nodeBounds(single), handle);
                return (
                  <rect
                    key={handle}
                    x={point.x - handleSize / 2}
                    y={point.y - handleSize / 2}
                    width={handleSize}
                    height={handleSize}
                    className='fill-base-surface stroke-focus pointer-events-auto'
                    strokeWidth={unit}
                    style={{ cursor: cursorFor(handle) }}
                    onPointerDown={(event) => onHandlePointerDown?.(single, handle, event)}
                  />
                );
              })}
            </g>
          )}
        {/* A parametric shape's adjust handles, over its resize handles: a dot of another colour sets a parameter. */}
        {single && isShapeNode(single) && capabilities.update && !single.locked && (
          <g data-testid='shape-handles'>
            {shapeNodeHandles(single).map(({ param, at }) => (
              <circle
                key={param}
                data-testid='shape-handle'
                data-param={param}
                cx={at.x}
                cy={at.y}
                r={SHAPE_HANDLE_RADIUS * unit}
                className={mx(
                  'stroke-base-surface pointer-events-auto cursor-move hover:fill-rose-400',
                  drag?.kind === 'param' && drag.param === param ? 'fill-rose-400' : 'fill-rose-500',
                )}
                strokeWidth={1.5 * unit}
                onPointerDown={(event) => onParamPointerDown?.(single, param, event)}
              />
            ))}
          </g>
        )}
        {edited && hasVertices(edited) && (
          <VertexHandles
            node={edited}
            closed={isPolylineNode(edited) && edited.params?.closed === true}
            selected={vertexEditing?.vertex}
            unit={unit}
            onVertexPointerDown={onVertexPointerDown}
            onVertexMidpointPointerDown={onVertexMidpointPointerDown}
            onBendPointerDown={onBendPointerDown}
          />
        )}
        {/* A link's end and control-point handles all move it, so they follow the `update` capability together. */}
        {selectedLinks.map((link) => linkHandles(link, false))}
        {band && (
          <path
            d={curvePath(band.from, { point: band.to, side: oppositeSide(band.from.side), free: true })}
            className='fill-none stroke-focus'
            strokeWidth={2 * unit}
            strokeDasharray={`${6 * unit} ${4 * unit}`}
          />
        )}
        {/* A link end over empty canvas carries a connection circle, as an end on a port does. */}
        {(drag?.kind === 'link' || drag?.kind === 'end') && !drag.target && (
          <circle
            data-testid='free-end'
            cx={drag.to.x}
            cy={drag.to.y}
            r={portRadius}
            className='fill-focus stroke-focus pointer-events-none'
            strokeWidth={portStroke}
          />
        )}
        {drag?.kind === 'vertices' && (
          <VertexBand drag={drag} unit={unit} curved={registry[drag.node]?.curved === true} />
        )}
        {/* A stroke being drawn freehand: the pointer's path so far, which is the line that will land. */}
        {drag?.kind === 'freehand' && (
          <polyline
            data-testid='freehand-stroke'
            points={drag.points.map(({ x, y }) => `${x},${y}`).join(' ')}
            className='fill-none stroke-focus pointer-events-none'
            strokeWidth={2 * unit}
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        )}
        {marquee && <Marquee bounds={marquee} strokeWidth={unit} />}
        {landing?.map((frame, index) => (
          <rect
            key={index}
            data-testid='landing-frame'
            x={frame.x}
            y={frame.y}
            width={frame.width}
            height={frame.height}
            className={mx('fill-none', blocked ? 'stroke-error-border' : 'stroke-focus')}
            data-blocked={blocked || undefined}
            strokeWidth={unit}
            strokeDasharray={`${4 * unit} ${4 * unit}`}
          />
        ))}
        {dropRing && (
          <polygon
            data-testid='drop-hull'
            points={dropRing.map(({ x, y }) => `${x},${y}`).join(' ')}
            className='fill-none stroke-focus pointer-events-none'
            strokeWidth={2 * unit}
          />
        )}
        {createFrame && (
          <rect
            data-testid='create-frame'
            x={createFrame.x}
            y={createFrame.y}
            width={createFrame.width}
            height={createFrame.height}
            // Unfilled, so the ghost under it is the shape as it will land; only a refused drop is filled, in red.
            className={blocked ? 'fill-error-surface stroke-error-border' : 'fill-none stroke-focus'}
            data-blocked={blocked || undefined}
            strokeWidth={unit}
          />
        )}
      </svg>
    );
  },
);

ControlFrame.displayName = 'ControlFrame';

/**
 * A line being drawn vertex by vertex: the segments placed, the next one following the pointer, and a dot per vertex;
 * the first ringed while a press there would close the line.
 */
const VertexBand = ({
  drag,
  unit,
  curved,
}: {
  drag: Extract<Drag, { kind: 'vertices' }>;
  unit: number;
  /** The tool draws a curve through its points: the band is that curve, through the pointer too. */
  curved?: boolean;
}) => {
  const [first] = drag.points;
  const last = drag.points[drag.points.length - 1];
  const closing =
    drag.points.length >= 3 && Math.hypot(drag.to.x - first.x, drag.to.y - first.y) <= VERTEX_SNAP_PX * unit;
  // The line as it would land were the next press here: closed on the first vertex, else through the pointer.
  const through = closing || (drag.to.x === last.x && drag.to.y === last.y) ? drag.points : [...drag.points, drag.to];
  return (
    <g data-testid='vertex-band' className='pointer-events-none'>
      {curved ? (
        <path
          data-testid='vertex-band-curve'
          // A frame of one unit a side leaves the points where they are in the scene.
          d={polylinePath({ width: 1, height: 1 }, through, { closed: closing, bends: smoothBends(through, closing) })}
          className='fill-none stroke-focus'
          strokeWidth={2 * unit}
        />
      ) : (
        <>
          <polyline
            points={drag.points.map(({ x, y }) => `${x},${y}`).join(' ')}
            className='fill-none stroke-focus'
            strokeWidth={2 * unit}
          />
          <line
            x1={last.x}
            y1={last.y}
            x2={closing ? first.x : drag.to.x}
            y2={closing ? first.y : drag.to.y}
            className='stroke-focus'
            strokeWidth={2 * unit}
            strokeDasharray={`${6 * unit} ${4 * unit}`}
          />
        </>
      )}
      {drag.points.map(({ x, y }, index) => (
        <circle
          key={index}
          cx={x}
          cy={y}
          r={(index === 0 && closing ? 6 : 3) * unit}
          className={index === 0 && closing ? 'fill-focus stroke-focus' : 'fill-base-surface stroke-focus'}
          strokeWidth={unit}
        />
      ))}
    </g>
  );
};

type VertexHandlesProps = Pick<
  ControlFrameProps,
  'onVertexPointerDown' | 'onVertexMidpointPointerDown' | 'onBendPointerDown'
> & {
  node: Node & VertexShape;
  closed: boolean;
  /** The vertex last pressed, which Delete removes. */
  selected?: number;
  unit: number;
};

/** A node's vertices in vertex edit mode: a small square to drag at each vertex and a dot to add one mid-segment. */
const VertexHandles = ({
  node,
  closed,
  selected,
  unit,
  onVertexPointerDown,
  onVertexMidpointPointerDown,
  onBendPointerDown,
}: VertexHandlesProps) => {
  const vertices = polylineVertices(node);
  const bends = polylineBends(node);
  const size = 7 * unit;
  return (
    <g data-testid='vertex-handles'>
      {/* Each bent segment's controls: a parabola's one is tied to both its ends, a cubic's two to an end each. */}
      {bends.flatMap(({ segment, control, second }) => {
        const [from, to] = [vertices[segment], vertices[(segment + 1) % vertices.length]];
        const handles: { handle: BendHandle; at: Point; ends: (Point | undefined)[] }[] = second
          ? [
              { handle: 'control', at: control, ends: [from] },
              { handle: 'second', at: second, ends: [to] },
            ]
          : [{ handle: 'control', at: control, ends: [from, to] }];
        return handles.map(({ handle, at, ends }) => (
          <g key={`bend-${segment}-${handle}`}>
            {ends.map(
              (end, index) =>
                end && (
                  <line
                    key={index}
                    x1={end.x}
                    y1={end.y}
                    x2={at.x}
                    y2={at.y}
                    className='stroke-focus/60 pointer-events-none'
                    strokeWidth={unit}
                  />
                ),
            )}
            <circle
              data-testid='bend-handle'
              data-segment={segment}
              data-handle={handle}
              cx={at.x}
              cy={at.y}
              r={4 * unit}
              className='fill-base-surface stroke-focus pointer-events-auto cursor-move hover:fill-focus'
              strokeWidth={unit}
              onPointerDown={(event) => onBendPointerDown?.(node, segment, handle, event)}
            />
          </g>
        ));
      })}
      {/* Midpoints first, so a vertex wins wherever the two land on each other. */}
      {polylineMidpoints(vertices, closed, bends).map(({ index, point }) => (
        <circle
          key={`midpoint-${index}`}
          data-testid='vertex-midpoint'
          cx={point.x}
          cy={point.y}
          r={4 * unit}
          // Solid, ringed in the canvas colour, so it reads over the line's own stroke.
          className='fill-focus stroke-base-surface pointer-events-auto cursor-copy hover:stroke-focus'
          strokeWidth={1.5 * unit}
          onPointerDown={(event) => onVertexMidpointPointerDown?.(node, index, point, event)}
        />
      ))}
      {vertices.map((point, index) => (
        <rect
          key={index}
          data-testid='vertex-handle'
          data-index={index}
          x={point.x - size / 2}
          y={point.y - size / 2}
          width={size}
          height={size}
          className={mx(
            'stroke-focus pointer-events-auto cursor-move hover:fill-focus',
            selected === index ? 'fill-focus' : 'fill-base-surface',
          )}
          strokeWidth={unit}
          onPointerDown={(event) => onVertexPointerDown?.(node, index, event)}
        />
      ))}
    </g>
  );
};
