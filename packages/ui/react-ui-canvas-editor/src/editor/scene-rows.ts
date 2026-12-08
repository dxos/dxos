//
// Copyright 2026 DXOS.org
//

import {
  type TreeExpansion,
  type ViewPlace,
  type ViewTreeItem,
  between,
  deferred,
  expandTree,
} from '@dxos/react-ui-canvas';
import {
  type ElementEndpoint,
  type Layer,
  type LayoutIntent,
  LINK_KIND,
  type ModelIntent,
  type Scene,
  containerOf,
  findLayout,
  isContainerKind,
  linkPath,
  resolveLayout,
  rootScene,
  sceneLayout,
} from '@dxos/scene';

import { type ObjectEntry } from '../components/index.ts';

// The shared inspectors (Views, Objects, Layers) read their rows from a scene document of either dimension.

type LayoutLike = Pick<Scene.LayoutRecord, 'elements' | 'layers'>;

/** Bottom first by fractional `z`; an element with none draws first. */
const byZ = (left: { z?: string }, right: { z?: string }) =>
  (left.z ?? '') < (right.z ?? '') ? -1 : (left.z ?? '') > (right.z ?? '') ? 1 : 0;

/** The layers a layout keeps, bottom first. */
export const layersOf = (layout: LayoutLike): Layer[] =>
  Object.values(layout.layers ?? {}).sort((left, right) => (left.z < right.z ? -1 : left.z > right.z ? 1 : 0));

/** The elements on a hidden layer, which are neither drawn nor picked. */
export const hiddenElements = (layout: LayoutLike): ReadonlySet<string> => {
  const hidden = new Set(
    layersOf(layout)
      .filter((layer) => layer.hidden)
      .map((layer) => layer.id),
  );
  return new Set(
    Object.values(layout.elements)
      .filter((element) => element.layer !== undefined && hidden.has(element.layer))
      .map((element) => element.id),
  );
};

/**
 * The library: the model's objects with how many elements across the document place each. A group's, a hull's and a
 * View's object is left out, since none is a definition to place again.
 */
export const objectEntries = (doc: Scene.SceneDocument): ObjectEntry[] => {
  const counts = new Map<string, number>();
  const contained = new Set<string>();
  for (const layout of doc.layouts) {
    for (const element of Object.values(layout.elements)) {
      if (element.object !== undefined) {
        counts.set(element.object, (counts.get(element.object) ?? 0) + 1);
        const container = containerOf(doc, layout, element.id);
        container !== undefined && container !== 'object' && contained.add(element.object);
      }
    }
  }
  // An object no element places is still not the library's where its kind or its parts say what it is.
  const listed = (object: Scene.ModelObject) =>
    !contained.has(object.id) &&
    !isContainerKind(object.kind) &&
    !(object.parts !== undefined && findLayout(doc, object.parts)?.anonymous);
  return doc.models.flatMap((model) =>
    Object.values(model.objects)
      .filter(listed)
      .map((object) => ({
        id: object.id,
        name: object.id,
        instances: counts.get(object.id) ?? 0,
      })),
  );
};

/** Whether an element is a hull: the border as drawn with nothing inside it, or a group's Instance that draws one. */
const isHull = (element: Scene.Element): boolean =>
  element.kind === 'hull' || Reflect.get(element, 'hull') !== undefined;

/** What a row's icon is drawn for: a 2D link's path, as its tool on the rail is named, else the element's kind. */
const iconType = (layout: Scene.LayoutRecord, id: string, kind: string | undefined): string | undefined => {
  const link = layout.dim === '2d' && kind === LINK_KIND ? layout.elements[id] : undefined;
  return link ? linkPath(link) : kind;
};

/** A selected element as its layout resolves it, and the layout that stores it. */
export type SelectedElement = { element: ReturnType<typeof resolveLayout>[string]; layout: string };

/** The layout a holder's parts are, where it has any the walk has not been through. */
const partsOf = (
  doc: Scene.SceneDocument,
  layout: Scene.LayoutRecord,
  holder: Scene.Element,
  seen: ReadonlySet<string>,
): Scene.LayoutRecord | undefined => {
  const parts = resolveLayout(doc, layout)[holder.id]?.parts;
  return parts === undefined || seen.has(parts) ? undefined : findLayout(doc, parts);
};

/** The groups of the hulls a layout places, and of the hulls inside those: every list whose shapes it draws as its own. */
const hullGroups = (doc: Scene.SceneDocument, layout: Scene.LayoutRecord): Scene.LayoutRecord[] => {
  const seen = new Set([layout.id]);
  const groups: Scene.LayoutRecord[] = [];
  for (const queue = [layout]; queue.length > 0;) {
    const current = queue.shift();
    for (const holder of current ? Object.values(current.elements).filter(isHull) : []) {
      const group = current && partsOf(doc, current, holder, seen);
      if (group) {
        seen.add(group.id);
        groups.push(group);
        queue.push(group);
      }
    }
  }
  return groups;
};

/**
 * The element `id` selected in `layout`, and the layout it is stored in: `layout` itself, or the parts of something it
 * places. A hull's shapes are drawn and selected in the scene but stored with its group, and so is a part of an Object
 * edited in place, which is stored in the Object's definition. Every hull is looked in first, through the hulls inside
 * it, and only then any Object: a hull's shapes' ids are the scene's own, where two Objects may each have a part of
 * one name.
 */
export const selectedElement = (
  doc: Scene.SceneDocument,
  layout: Scene.LayoutRecord,
  id: string,
): SelectedElement | undefined => {
  const found = (stored: Scene.LayoutRecord): SelectedElement | undefined => {
    const element = stored.elements[id] && resolveLayout(doc, stored)[id];
    return element ? { element, layout: stored.id } : undefined;
  };
  if (layout.elements[id]) {
    return found(layout);
  }
  const groups = hullGroups(doc, layout);
  const inHull = groups.flatMap((group) => found(group) ?? [])[0];
  if (inHull) {
    return inHull;
  }
  const drawn = new Set([layout.id, ...groups.map((group) => group.id)]);
  for (const scope of [layout, ...groups]) {
    for (const holder of Object.values(scope.elements).filter((element) => !isHull(element))) {
      const definition = partsOf(doc, scope, holder, drawn);
      const part = definition && found(definition);
      if (part) {
        return part;
      }
    }
  }
  return undefined;
};

/** Whether a layout has elements to list: one with none queues no rows, so the budget can never mark it `truncated`. */
const hasElements = (layout: Scene.LayoutRecord): boolean => hasKey(layout.elements);

/** Whether `record` has a key of its own, stopping at the first. */
const hasKey = (record: object): boolean => {
  for (const key in record) {
    if (Object.hasOwn(record, key)) {
      return true;
    }
  }
  return false;
};

/** The hull a row's element is inside, and the scene that hull is drawn in. */
type Held = { scene: string; group: string };

/**
 * The views tree over a document's scene, as the 2D tree has always read (VIEWS.md §4): its layout as the root row; an
 * element whose parts are a View is that View's row, with the View's path and its contents as children; an element
 * placing a composite shows the composite's parts read-only, each selected inside the composite opened on its own.
 * A hull is the exception among composites: its shapes are drawn and edited in the scene that places it, so their
 * rows are not read-only and select where they stand. Rows past `MAX_VIEW_TREE_ROWS` are `truncated`.
 */
export const layoutTree = (doc: Scene.SceneDocument, scene = rootScene(doc)): ViewTreeItem => {
  const root = sceneLayout(doc, scene);
  // Cached per layout, as `for...in` lists a record's keys before its first step and a layout recurs on many paths.
  const filled = new Map<string, boolean>();
  const isFilled = (layout: Scene.LayoutRecord): boolean => {
    const known = filled.get(layout.id);
    if (known !== undefined) {
      return known;
    }
    const has = hasElements(layout);
    filled.set(layout.id, has);
    return has;
  };
  const rowsOf = (
    layout: Scene.LayoutRecord,
    path: string[],
    prefix: string,
    object: ViewPlace | undefined,
    seen: Set<string>,
    defer: (expansion: TreeExpansion) => void,
    held?: Held,
  ): ViewTreeItem[] => {
    const resolved = resolveLayout(doc, layout);
    const inObject = object ? { readonly: true, object } : {};
    // Rows list front first, as a list of what is drawn reads: the row at the top is what is on top.
    return Object.values(layout.elements)
      .sort(byZ)
      .reverse()
      .map((element): ViewTreeItem => {
        const item = resolved[element.id];
        const parts = item?.parts === undefined || seen.has(item.parts) ? undefined : findLayout(doc, item.parts);
        const id = `${prefix}${element.id}`;
        const row = {
          id,
          element: element.id,
          container: layout.id,
          label: element.label ?? element.id,
          type: iconType(layout, element.id, item?.kind),
          ...inObject,
          ...held,
          ...(isHull(element) ? { hull: true } : {}),
        };
        const inside = parts && new Set([...seen, parts.id]);
        if (parts && inside && parts.kind !== 'composite') {
          const view = [...path, parts.id];
          return {
            ...row,
            kind: 'view',
            path: view,
            children: deferred(
              defer,
              isFilled(parts)
                ? (next) =>
                    rowsOf(
                      parts,
                      view,
                      `${id}/`,
                      object && { ...object, path: [...object.path, parts.id] },
                      inside,
                      next,
                    )
                : undefined,
            ),
          };
        }
        return {
          ...row,
          kind: element.kind === 'link' ? 'link' : parts ? 'instance' : 'node',
          path,
          children: deferred(
            defer,
            !parts || !inside || !isFilled(parts)
              ? undefined
              : isHull(element)
                ? (next) =>
                    rowsOf(parts, path, `${id}/`, object, inside, next, {
                      scene: held?.scene ?? layout.id,
                      group: element.id,
                    })
                : (next) => rowsOf(parts, path, `${id}/`, { path: [parts.id], isolate: parts.id }, inside, next),
          ),
        };
      });
  };
  if (!root) {
    return { id: 'empty', kind: 'view', path: [], label: '', children: [] };
  }
  const children: ViewTreeItem[] = [];
  expandTree({ into: children, rows: (defer) => rowsOf(root, [root.id], '', undefined, new Set([root.id]), defer) });
  return { id: root.id, kind: 'view', path: [root.id], label: root.name ?? scene?.name ?? root.id, children };
};

/** The document as drawn: each layout without its hidden layers' elements, or the links bound to them. */
export const withoutHidden = (doc: Scene.SceneDocument): Scene.SceneDocument => {
  let changed = false;
  const layouts = doc.layouts.map((layout) => {
    const hidden = hiddenElements(layout);
    if (hidden.size === 0) {
      return layout;
    }
    changed = true;
    const bound = (end?: ElementEndpoint) => end?.node !== undefined && hidden.has(end.node);
    const keep = <E extends Pick<Scene.Element2D, 'source' | 'target'>>(elements: Readonly<Record<string, E>>) =>
      Object.fromEntries(
        Object.entries(elements).filter(
          ([id, element]) => !hidden.has(id) && !bound(element.source) && !bound(element.target),
        ),
      );
    return layout.dim === '2d'
      ? { ...layout, elements: keep(layout.elements) }
      : { ...layout, elements: keep(layout.elements) };
  });
  return changed ? { ...doc, layouts } : doc;
};

/** The layers (bottom first) with `id` moved to `index`, its `z` between its new neighbours'. */
export const movedLayers = (layers: readonly Layer[], id: string, index: number): Layer[] => {
  const layer = layers.find((entry) => entry.id === id);
  if (!layer) {
    return [...layers];
  }
  const others = layers.filter((entry) => entry.id !== id);
  const at = Math.max(0, Math.min(index, others.length));
  others.splice(at, 0, { ...layer, z: between(others[at - 1]?.z, others[at]?.z) });
  return others;
};

/** Merging `ids` into `into`: the layers left, and the intent that moves the merged layers' elements onto `into`. */
export const mergedLayers = (
  layout: LayoutLike,
  ids: readonly string[],
  into: string,
): { layers: Layer[]; intent: LayoutIntent } => {
  const merged = new Set(ids.filter((id) => id !== into));
  return {
    layers: layersOf(layout).filter((layer) => !merged.has(layer.id)),
    intent: {
      kind: 'batch',
      intents: Object.values(layout.elements)
        .filter((element) => element.layer !== undefined && merged.has(element.layer))
        .map((element) => ({ kind: 'update', id: element.id, path: ['layer'], value: into })),
    },
  };
};

/** The intent that draws `id` just before or after `target`, among the layout's nodes (or its links). */
export const restackIntent = (
  layout: LayoutLike,
  id: string,
  target: string,
  position: 'before' | 'after',
): LayoutIntent => {
  const link = (element: Pick<Scene.Element2D, 'source'>) => element.source !== undefined;
  const moved = layout.elements[id];
  const siblings = Object.values(layout.elements)
    .filter((element) => element.id !== id && moved !== undefined && link(element) === link(moved))
    .sort(byZ);
  const index = siblings.findIndex((element) => element.id === target);
  const [low, high] =
    position === 'before' ? [siblings[index - 1], siblings[index]] : [siblings[index], siblings[index + 1]];
  return { kind: 'reorder', id, order: between(low?.z, high?.z) };
};

/** A copy of a model object under the first free `<id>-n` id, or undefined when no model holds it. */
export const duplicateObject = (doc: Scene.SceneDocument, id: string): ModelIntent | undefined => {
  const model = doc.models.find((entry) => entry.objects[id] !== undefined);
  const object = model?.objects[id];
  if (!model || !object) {
    return undefined;
  }
  let index = 2;
  while (model.objects[`${id}-${index}`] !== undefined) {
    index++;
  }
  return { kind: 'define', model: model.id, object: { ...object, id: `${id}-${index}` } };
};
