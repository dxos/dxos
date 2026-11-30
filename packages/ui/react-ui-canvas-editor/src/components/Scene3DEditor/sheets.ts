//
// Copyright 2026 DXOS.org
//

//
// Group and Ungroup over drawn sheets, as SketchUp has them: a group of faces that encloses a volume is a solid, which
// moves, extrudes and joins as a cube does; ungrouped, its faces are drawn sheets again.
//

import { type LayoutIntent, type Scene, closesShell, faceEdges, solidOperands } from '@dxos/scene';

import { freeIds } from './erase.ts';

/** A layout edit made in place of a command's model edit, and what is selected once it is applied. */
export type SheetsEdit = { intent: LayoutIntent; select: readonly string[] };

const ZERO: Scene.Vec3 = { x: 0, y: 0, z: 0 };

/**
 * The solid Group makes of the selected sheets where they close but for at most one flat rim, the edges round them
 * selected too or not, as a sweep or select-all takes both; undefined for any other selection, which Group then
 * groups as it does any elements.
 */
export const sheetsGroup = (
  layout: Scene.LayoutRecord | undefined,
  selection: readonly string[],
): SheetsEdit | undefined => {
  if (layout?.dim !== '3d') {
    return undefined;
  }
  const faces = selection.filter((id) => layout.elements[id]?.kind === 'face');
  const bounding = new Set(faces.flatMap((face) => faceEdges(layout.elements[face])));
  const others = selection.filter((id) => layout.elements[id]?.kind !== 'face');
  if (!others.every((id) => bounding.has(id)) || !closesShell(layout.elements, faces)) {
    return undefined;
  }
  const [id] = freeIds(layout.elements, 'shell', 1);
  return id === undefined ? undefined : { intent: { kind: 'shell', id, faces }, select: [id] };
};

/**
 * Ungroup of a shell `id`: the solid goes and its sheets are drawn again, carried by the move it took, and selected.
 * Undefined for any other element, and for a shell that was turned or resized, which its edges cannot follow apart.
 */
export const sheetsUngroup = (
  layout: Scene.LayoutRecord | undefined,
  id: string | undefined,
): SheetsEdit | undefined => {
  if (id === undefined || layout?.dim !== '3d') {
    return undefined;
  }
  const { elements } = layout;
  const element = elements[id];
  if (!element || element.kind !== 'solid' || element.props?.op !== 'shell') {
    return undefined;
  }
  if (element.rotation !== undefined || element.scale !== undefined) {
    return undefined;
  }
  const faces = solidOperands(element.props?.operands);
  const edges = [...new Set(faces.flatMap((face) => faceEdges(elements[face])))];
  const { x, y, z } = element.center ?? ZERO;
  if (x === 0 && y === 0 && z === 0) {
    return { intent: { kind: 'delete', ids: [id] }, select: faces };
  }
  // As SketchUp explodes a group where it is drawn: an edge a face outside the shell also names stays for that face,
  // and the sheets take a copy of it where the shell moved it.
  const inside = new Set(faces);
  const outside = new Set(
    Object.values(elements)
      .filter((other) => !inside.has(other.id))
      .flatMap(faceEdges),
  );
  const shared = edges.filter((edge) => outside.has(edge));
  const ids = freeIds(elements, 'edge', shared.length);
  const copies = new Map(shared.flatMap((edge, index): [string, string][] => (ids[index] ? [[edge, ids[index]]] : [])));
  const copied = shared.flatMap((edge): LayoutIntent[] => {
    const original = elements[edge];
    const copy = copies.get(edge);
    if (!original || !copy) {
      return [];
    }
    const { hidden: _hidden, ...drawn } = original;
    const center = original.center ?? ZERO;
    return [
      {
        kind: 'create',
        element: { ...drawn, id: copy, center: { x: center.x + x, y: center.y + y, z: center.z + z } },
      },
    ];
  });
  const renamed = faces.flatMap((face): LayoutIntent[] => {
    const named = faceEdges(elements[face]);
    return named.some((edge) => copies.has(edge))
      ? [
          {
            kind: 'update',
            id: face,
            path: ['props', 'edges'],
            value: named.map((edge) => copies.get(edge) ?? edge).join(' '),
          },
        ]
      : [];
  });
  const carried = edges.filter((edge) => !outside.has(edge));
  return {
    intent: {
      kind: 'batch',
      intents: [
        { kind: 'delete', ids: [id] },
        ...(carried.length > 0 ? [{ kind: 'move' as const, ids: carried, delta: { x, y, z } }] : []),
        ...copied,
        ...renamed,
      ],
    },
    select: faces,
  };
};
