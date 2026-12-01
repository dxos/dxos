//
// Copyright 2026 DXOS.org
//

import {
  type ElementEndpoint,
  type Resolved3D,
  Scene,
  type Style3D,
  bounds3D,
  containerOf,
  findLayout,
  fitChild,
  isGrouping,
  radiusOf,
  resolveLayout3D,
  rootScene,
} from '@dxos/scene';

import { scoreOf } from './score.ts';
import { edgeOf, facePlace } from './sketch.ts';

type Vec3 = Scene.Vec3;

/** Something to draw, in world space: an element of the scene's layout or of a composite's parts inside its frame. */
export type RenderItem = {
  /** Unique across the tree: the element ids on the path to it, joined by `/`. */
  key: string;
  id: string;
  /** The resolved elements of the layout the element belongs to, which a solid evaluates its operation tree against. */
  elements: Readonly<Record<string, Resolved3D>>;
  type: string;
  label?: string;
  center: Vec3;
  scale: Vec3;
  rotation: Vec3;
  style?: Style3D;
  /** Set on a composite element, which draws as a frame round its parts. */
  frame?: boolean;
};

export type RenderLink = { key: string; from: Vec3; to: Vec3; style?: Style3D };

/** A line scored across a face of a drawn item, in that item's own coordinates, so it is drawn on the item as it stands. */
export type RenderScore = { key: string; target: string; face: Vec3; points: Vec3[] };

export type RenderList = { items: RenderItem[]; links: RenderLink[]; scores?: RenderScore[] };

/** `world = offset + local * scale`. */
type Transform = { offset: Vec3; scale: number };

const IDENTITY: Transform = { offset: { x: 0, y: 0, z: 0 }, scale: 1 };
const UNIT: Vec3 = { x: 1, y: 1, z: 1 };
const ZERO: Vec3 = { x: 0, y: 0, z: 0 };

const apply = ({ offset, scale }: Transform, point: Vec3): Vec3 => ({
  x: offset.x + point.x * scale,
  y: offset.y + point.y * scale,
  z: offset.z + point.z * scale,
});

const scaled = (vector: Vec3, scale: number): Vec3 => ({
  x: vector.x * scale,
  y: vector.y * scale,
  z: vector.z * scale,
});

/** `outer ∘ inner`: first the inner transform, then the outer. */
const compose = (outer: Transform, inner: Transform): Transform => ({
  offset: apply(outer, inner.offset),
  scale: outer.scale * inner.scale,
});

/** A layout's resolved elements with each group's members in their place: what a frame round the layout must hold. */
const drawnElements = (
  doc: Scene.SceneDocument,
  layout: Scene.LayoutRecord3D,
  path: readonly string[] = [layout.id],
): Record<string, Resolved3D> => {
  const elements = resolveLayout3D(doc, layout);
  return Object.fromEntries(
    Object.entries(elements).flatMap(([key, element]): [string, Resolved3D][] => {
      const parts = element.parts === undefined ? undefined : findLayout(doc, element.parts);
      if (!isGrouping(containerOf(doc, layout, element.id)) || parts?.dim !== '3d' || path.includes(parts.id)) {
        return [[key, element]];
      }
      const offset = element.center ?? ZERO;
      return Object.entries(drawnElements(doc, parts, [...path, parts.id])).map(([member, part]) => [
        `${key}/${member}`,
        part.center ? { ...part, center: apply({ offset, scale: 1 }, part.center) } : part,
      ]);
    }),
  );
};

/**
 * Everything a document's 3D scene draws, in world space: its layout's elements and links, with each composite's parts
 * layout placed inside its frame (design call 23), and the lines scored across a drawn element's faces. Hidden elements,
 * groups and unplaced elements draw nothing; a link
 * whose end is missing is skipped (Review Focus 1); a layout already on the path is not entered again (Review Focus 2).
 */
export const renderList = (
  doc: Scene.SceneDocument,
  scene: Scene.SceneRecord | undefined = rootScene(doc),
  overrides?: Readonly<Record<string, Partial<Scene.Element3D>>>,
): RenderList => {
  const items: RenderItem[] = [];
  const links: RenderLink[] = [];
  const scores: RenderScore[] = [];

  /** Draws a layout's elements; returns where each was placed, so links to a group's ports find its members. */
  const visit = (
    layout: Scene.LayoutRecord3D,
    transform: Transform,
    prefix: string,
    path: readonly string[],
  ): ReadonlyMap<string, Vec3> => {
    const keyOf = (id: string) => (prefix ? `${prefix}/${id}` : id);
    // Overrides apply to the scene's own layout only, before resolving, as an element's own values would.
    const own =
      prefix === '' && overrides
        ? {
            ...layout,
            elements: Object.fromEntries(
              Object.entries(layout.elements).map(([key, element]) => [key, { ...element, ...overrides[element.id] }]),
            ),
          }
        : layout;
    const elements = resolveLayout3D(doc, own);
    const placed = new Map<string, Vec3>();
    const ports = new Map<string, ReadonlyMap<string, Vec3>>();
    for (const element of Object.values(elements)) {
      const parts = element.parts === undefined ? undefined : findLayout(doc, element.parts);
      // A group draws only its members, where they are relative to it (fit `none`, decision 18).
      if (isGrouping(containerOf(doc, own, element.id))) {
        if (!element.hidden && parts?.dim === '3d' && !path.includes(parts.id)) {
          const placement = {
            offset: apply(transform, element.center ?? ZERO),
            scale: transform.scale * (element.scale?.x ?? 1),
          };
          ports.set(element.id, visit(parts, placement, keyOf(element.id), [...path, parts.id]));
        }
        continue;
      }
      // A face stands where its edges do: its item is placed at their middle, and none is drawn while they do not
      // close a flat loop.
      const face = element.kind === 'face' ? facePlace(elements, element.id) : undefined;
      // A solid's geometry is its operands', placed where they are, so it needs no position of its own.
      const local =
        element.kind === 'face'
          ? face?.center
          : (element.center ?? (element.kind === 'solid' || element.kind === 'edge' ? ZERO : undefined));
      // An edge with no line to draw would be drawn as a box, which is what a kind with no geometry of its own gets.
      if (element.hidden || !local || element.kind === 'link' || (element.kind === 'edge' && !edgeOf(element))) {
        continue;
      }
      const center = apply(transform, local);
      placed.set(element.id, center);
      const composite = element.parts !== undefined;
      const item: RenderItem = {
        key: keyOf(element.id),
        id: element.id,
        elements,
        type: element.kind,
        center,
        // A face's size and turn are its edges': any of its own would be applied a second time.
        scale: scaled(face ? UNIT : (element.scale ?? UNIT), transform.scale),
        rotation: face ? ZERO : (element.rotation ?? ZERO),
        ...(element.label !== undefined ? { label: element.label } : {}),
        ...(element.overrides ? { style: element.overrides } : {}),
        ...(composite ? { frame: true } : {}),
      };
      items.push(item);
      if (parts?.dim === '3d' && !path.includes(parts.id)) {
        const fit = fitChild({ center: local, radius: radiusOf(element) }, bounds3D(drawnElements(doc, parts)));
        visit(parts, compose(transform, fit), item.key, [...path, parts.id]);
      }
    }
    for (const element of Object.values(elements)) {
      const score = element.hidden ? undefined : scoreOf(element);
      // A score lies on its target's face, so it is drawn only where its target is: not on one a solid stands in for.
      if (score && placed.has(score.target)) {
        scores.push({ key: keyOf(element.id), target: keyOf(score.target), face: score.face, points: score.points });
      }
    }
    for (const element of Object.values(elements)) {
      if (element.kind !== 'link' || element.hidden || !element.source || !element.target) {
        continue;
      }
      const at = (end: ElementEndpoint) =>
        end.node === undefined
          ? undefined
          : end.port !== undefined && ports.has(end.node)
            ? ports.get(end.node)?.get(end.port)
            : placed.get(end.node);
      const from = at(element.source);
      const to = at(element.target);
      if (from && to) {
        links.push({ key: keyOf(element.id), from, to, ...(element.overrides ? { style: element.overrides } : {}) });
      }
    }
    return placed;
  };

  const layout = scene && findLayout(doc, scene.layout);
  if (scene?.dim === '3d' && layout?.dim === '3d') {
    visit(layout, IDENTITY, '', [layout.id]);
  }
  return { items, links, scores };
};
