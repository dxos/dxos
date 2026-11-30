//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { type Drawn, type Loop, type Segment, drawLine, loopsThrough, ringNormal } from './loops.ts';

const UP: Scene.Vec3 = { x: 0, y: 1, z: 0 };
const at = (x: number, z: number): Scene.Vec3 => ({ x, y: 0, z });

/** A sketch being drawn: its edges and faces, and the names it has given out. */
const sketch = () => {
  let segments: Segment[] = [];
  let faces: Loop[] = [];
  const counts = { edge: 0, face: 0 };
  const nextId = (kind: 'edge' | 'face') => `${kind[0]}${++counts[kind]}`;
  const take = (drawn: Drawn) => {
    segments = [
      ...segments.map((segment) => drawn.changed.find(({ id }) => id === segment.id) ?? segment),
      ...drawn.created,
    ];
    faces = [
      ...faces
        .filter(({ id }) => !drawn.faces.deleted.includes(id))
        .map((face) => drawn.faces.changed.find(({ id }) => id === face.id) ?? face),
      ...drawn.faces.created,
    ];
    return drawn;
  };
  return {
    /** Draws a line through `points` in order, a segment at a time, and gives what the last segment did. */
    draw: (...points: Scene.Vec3[]): Drawn => {
      let last: Drawn = { created: [], changed: [], faces: { created: [], changed: [], deleted: [] } };
      points.slice(1).forEach((to, index) => {
        last = take(drawLine({ segments, faces, from: points[index], to, normal: UP, nextId }));
      });
      return last;
    },
    remove: (id: string) => {
      faces = faces.filter((face) => face.id !== id);
    },
    edges: () => segments.map(({ id }) => id),
    faces: () => faces.map(({ id, edges }) => ({ id, edges: [...edges].sort() })),
    segments: () => segments,
  };
};

describe('ringNormal', () => {
  test('a flat ring has the normal it turns counter-clockwise about; a line or a bent ring has none', () => {
    expect(ringNormal([at(0, 0), at(0, 2), at(2, 0)])).toEqual(UP);
    expect(ringNormal([at(0, 0), at(2, 0), at(0, 2)])).toEqual({ x: 0, y: -1, z: 0 });
    expect(ringNormal([at(0, 0), at(1, 0), at(2, 0)])).toBeUndefined();
    expect(ringNormal([at(0, 0), at(2, 0), at(2, 2), { x: 0, y: 1, z: 2 }])).toBeUndefined();
    expect(ringNormal([at(0, 0), at(1, 0)])).toBeUndefined();
  });
});

describe('drawLine', () => {
  test('three lines that close make a triangle: three edges, and one face on the last', () => {
    const drawing = sketch();
    expect(drawing.draw(at(0, 0), at(2, 0)).faces.created).toEqual([]);
    expect(drawing.draw(at(2, 0), at(0, 2)).faces.created).toEqual([]);
    const closed = drawing.draw(at(0, 2), at(0, 0));
    expect(closed.created.map(({ id }) => id)).toEqual(['e3']);
    expect(closed.faces.created.map(({ edges }) => [...edges].sort())).toEqual([['e1', 'e2', 'e3']]);
    expect(drawing.faces()).toEqual([{ id: 'f1', edges: ['e1', 'e2', 'e3'] }]);
  });

  test('a rectangle is four edges and one face, whichever way round it is drawn', () => {
    for (const corners of [
      [at(0, 0), at(4, 0), at(4, 2), at(0, 2)],
      [at(0, 0), at(0, 2), at(4, 2), at(4, 0)],
    ]) {
      const drawing = sketch();
      drawing.draw(...corners, corners[0]);
      expect(drawing.edges()).toEqual(['e1', 'e2', 'e3', 'e4']);
      expect(drawing.faces()).toEqual([{ id: 'f1', edges: ['e1', 'e2', 'e3', 'e4'] }]);
    }
  });

  test('a line corner to corner across a rectangle ends its face and makes the two triangles', () => {
    const drawing = sketch();
    drawing.draw(at(0, 0), at(4, 0), at(4, 2), at(0, 2), at(0, 0));
    const split = drawing.draw(at(0, 0), at(4, 2));
    expect(split.created.map(({ id }) => id)).toEqual(['e5']);
    expect(split.faces.deleted).toEqual(['f1']);
    expect(drawing.faces().map(({ edges }) => edges)).toEqual([
      ['e1', 'e2', 'e5'],
      ['e3', 'e4', 'e5'],
    ]);
  });

  test('a second rectangle drawn against a side shares that edge: three new edges, one new face', () => {
    const drawing = sketch();
    drawing.draw(at(0, 0), at(2, 0), at(2, 2), at(0, 2), at(0, 0));
    // The side from (2,0) to (2,2) is e2; the second rectangle stands on it.
    const second = drawing.draw(at(2, 0), at(4, 0), at(4, 2), at(2, 2));
    expect(drawing.edges()).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7']);
    expect(second.faces.created.map(({ edges }) => [...edges].sort())).toEqual([['e2', 'e5', 'e6', 'e7']]);
    expect(drawing.faces().map(({ id }) => id)).toEqual(['f1', 'f2']);
    // Drawn along the shared side as well, no edge is drawn twice and no face is made twice.
    const again = drawing.draw(at(2, 2), at(2, 0));
    expect(again.created).toEqual([]);
    expect(again.faces.created).toEqual([]);
  });

  test('an open chain, and a line that runs into a face and stops, make no face', () => {
    const drawing = sketch();
    expect(drawing.draw(at(0, 0), at(2, 0), at(2, 2), at(0, 2)).faces.created).toEqual([]);
    expect(drawing.faces()).toEqual([]);
    drawing.draw(at(0, 2), at(0, 0));
    expect(drawing.faces()).toHaveLength(1);
    // A spur from a corner into the rectangle: the loop round it is the rectangle's, which has its face.
    const spur = drawing.draw(at(0, 0), at(1, 1));
    expect(spur.faces).toEqual({ created: [], changed: [], deleted: [] });
  });

  test('a face that was deleted is not made again by a line elsewhere, and is by one along its edge', () => {
    const drawing = sketch();
    drawing.draw(at(0, 0), at(2, 0), at(2, 2), at(0, 2), at(0, 0));
    drawing.remove('f1');
    // A line apart from it, and one from its corner going away, pass through none of its loops.
    expect(drawing.draw(at(5, 0), at(7, 0)).faces.created).toEqual([]);
    expect(drawing.draw(at(2, 2), at(3, 3)).faces.created).toEqual([]);
    expect(drawing.faces()).toEqual([]);
    // Drawn over one of its edges, the loop through that edge is a face again, and no edge is drawn twice.
    const healed = drawing.draw(at(0, 0), at(2, 0));
    expect(healed.created).toEqual([]);
    expect(healed.faces.created.map(({ edges }) => [...edges].sort())).toEqual([['e1', 'e2', 'e3', 'e4']]);
  });

  test('a line that ends on the inside of an edge cuts it there, and a face that named it names both pieces', () => {
    const drawing = sketch();
    drawing.draw(at(0, 0), at(4, 0), at(4, 2), at(0, 2), at(0, 0));
    // From the middle of the bottom side (e1) to the middle of the top side (e3).
    const across = drawing.draw(at(2, 0), at(2, 2));
    expect(across.changed.map(({ id, from, to }) => [id, from.x, to.x])).toEqual([
      ['e1', 0, 2],
      ['e3', 4, 2],
    ]);
    // The other halves of the two sides, then the line itself.
    expect(across.created.map(({ id }) => id)).toEqual(['e5', 'e6', 'e7']);
    expect(across.faces.deleted).toEqual(['f1']);
    expect(
      drawing
        .faces()
        .map(({ edges }) => edges.join(' '))
        .sort(),
    ).toEqual(['e1 e4 e6 e7', 'e2 e3 e5 e7']);
    // A line that only touches a side from outside cuts the side and leaves the face, which names both pieces.
    const other = sketch();
    other.draw(at(0, 0), at(4, 0), at(4, 2), at(0, 2), at(0, 0));
    const touched = other.draw(at(2, -2), at(2, 0));
    expect(touched.faces.deleted).toEqual([]);
    expect(touched.faces.changed.map(({ edges }) => [...edges].sort())).toEqual([['e1', 'e2', 'e3', 'e4', 'e5']]);
  });

  test('a line that crosses edges between their ends cuts them and itself at each crossing', () => {
    const drawing = sketch();
    drawing.draw(at(0, 0), at(4, 0), at(4, 2), at(0, 2), at(0, 0));
    // Through the rectangle from below to above, across the bottom and top sides.
    const through = drawing.draw(at(1, -1), at(1, 3));
    // Each side's other half, then the line in three pieces: below, inside and above.
    expect(through.created).toHaveLength(5);
    expect(through.changed.map(({ id }) => id)).toEqual(['e1', 'e3']);
    expect(through.faces.deleted).toEqual(['f1']);
    expect(drawing.faces()).toHaveLength(2);
    expect(drawing.faces().every(({ edges }) => edges.length === 4)).toBe(true);
  });

  test('an edge off the plane takes no part in a loop on it', () => {
    const lifted: Segment = { id: 'up', from: at(0, 0), to: { x: 0, y: 2, z: 0 } };
    const flat: Segment[] = [
      { id: 'a', from: at(0, 0), to: at(2, 0) },
      { id: 'b', from: at(2, 0), to: at(0, 2) },
    ];
    const drawn = drawLine({
      segments: [...flat, lifted],
      faces: [],
      from: at(0, 2),
      to: at(0, 0),
      normal: UP,
      nextId: (kind) => `${kind}-new`,
    });
    expect(drawn.faces.created).toEqual([{ id: 'face-new', edges: expect.arrayContaining(['a', 'b', 'edge-new']) }]);
    expect(drawn.faces.created[0].edges).toHaveLength(3);
  });
});

describe('loopsThrough', () => {
  test('an edge between two faces is on both loops, and an outer edge on one', () => {
    const segments: Segment[] = [
      { id: 'a', from: at(0, 0), to: at(2, 0) },
      { id: 'b', from: at(2, 0), to: at(2, 2) },
      { id: 'c', from: at(2, 2), to: at(0, 2) },
      { id: 'd', from: at(0, 2), to: at(0, 0) },
      { id: 'x', from: at(0, 0), to: at(2, 2) },
    ];
    expect(loopsThrough(segments, ['x'], UP).map((loop) => [...loop].sort())).toEqual([
      ['a', 'b', 'x'],
      ['c', 'd', 'x'],
    ]);
    expect(loopsThrough(segments, ['a'], UP).map((loop) => [...loop].sort())).toEqual([['a', 'b', 'x']]);
    expect(loopsThrough(segments.slice(0, 3), ['a'], UP)).toEqual([]);
  });
});
