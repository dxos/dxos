//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { type Drawn, type Loop, type Segment, type Side, drawLine, loopsThrough, ringNormal } from './loops.ts';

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

  test('a line that crosses an edge at a shallow angle between their ends cuts both there', () => {
    const drawing = sketch();
    drawing.draw({ x: 0, y: 0, z: -0.001 }, { x: 100, y: 0, z: 0.001 });
    const crossed = drawing.draw(at(0, 0), at(100, 0));
    expect(
      crossed.changed.map(({ id, to }) => [id, Math.round(to.x * 1000) / 1000, Math.round(to.z * 1e6) / 1e6 + 0]),
    ).toEqual([['e1', 50, 0]]);
    // The edge's other half, then the line in two pieces either side of the crossing.
    expect(crossed.created).toHaveLength(3);
  });

  test('a bridge between nested rectangles keeps both faces, since no single ring replaces either', () => {
    const drawing = sketch();
    drawing.draw(at(0, 0), at(10, 0), at(10, 10), at(0, 10), at(0, 0));
    drawing.draw(at(3, 3), at(6, 3), at(6, 6), at(3, 6), at(3, 3));
    expect(drawing.faces().map(({ id }) => id)).toEqual(['f1', 'f2']);
    const bridge = drawing.draw(at(0, 0), at(3, 3));
    expect(bridge.faces).toEqual({ created: [], changed: [], deleted: [] });
    expect(drawing.faces().map(({ id }) => id)).toEqual(['f1', 'f2']);
  });

  test('a line across one cell of a large grid ends that cell alone', () => {
    const size = 24;
    const segments: Segment[] = [];
    const faces: Loop[] = [];
    const name = (axis: 'x' | 'z', row: number, column: number) => `${axis}${row}.${column}`;
    for (let row = 0; row <= size; row++) {
      for (let column = 0; column < size; column++) {
        segments.push({ id: name('x', row, column), from: at(column, row), to: at(column + 1, row) });
        segments.push({ id: name('z', row, column), from: at(row, column), to: at(row, column + 1) });
      }
    }
    for (let row = 0; row < size; row++) {
      for (let column = 0; column < size; column++) {
        const edges = [
          name('x', row, column),
          name('z', column + 1, row),
          name('x', row + 1, column),
          name('z', column, row),
        ];
        faces.push({ id: `cell${row}.${column}`, edges });
      }
    }
    let count = 0;
    const drawn = drawLine({
      segments,
      faces,
      from: at(5, 5),
      to: at(6, 6),
      normal: UP,
      nextId: (kind) => `${kind}${++count}`,
    });
    expect(drawn.faces.deleted).toEqual(['cell5.5']);
    expect(drawn.faces.created).toHaveLength(2);
    // Rebuilding the plane's graph for every face took seconds here; once a plane it takes milliseconds.
  }, 2_000);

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

describe('lines off the ground, among the edges of a solid', () => {
  // A block from -1 to 1 in x and z and 0 to 2 in y: its twelve edges, as a solid gives them.
  const corner = (x: number, y: number, z: number): Scene.Vec3 => ({ x, y, z });
  const BLOCK: Side[] = [0, 2].flatMap((y) => [
    { from: corner(-1, y, -1), to: corner(1, y, -1) },
    { from: corner(1, y, -1), to: corner(1, y, 1) },
    { from: corner(1, y, 1), to: corner(-1, y, 1) },
    { from: corner(-1, y, 1), to: corner(-1, y, -1) },
  ]);
  const POSTS: Side[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x, z]) => ({ from: corner(x, 0, z), to: corner(x, 2, z) }));
  const SIDES = [...BLOCK, ...POSTS];
  const APEX = corner(0, 3.5, 0);
  const TOP = [corner(1, 2, 1), corner(1, 2, -1), corner(-1, 2, -1), corner(-1, 2, 1)];

  /** A sketch drawn beside the block: what each line did, and all it holds. */
  const beside = () => {
    let segments: Segment[] = [];
    let faces: Loop[] = [];
    const counts = { edge: 0, face: 0 };
    const nextId = (kind: 'edge' | 'face') => `${kind[0]}${++counts[kind]}`;
    return {
      draw: (from: Scene.Vec3, to: Scene.Vec3): Drawn => {
        const drawn = drawLine({ segments, sides: SIDES, faces, from, to, nextId });
        segments = [
          ...segments.map((segment) => drawn.changed.find(({ id }) => id === segment.id) ?? segment),
          ...drawn.created,
        ];
        faces = [...faces.filter(({ id }) => !drawn.faces.deleted.includes(id)), ...drawn.faces.created];
        return drawn;
      },
      segments: () => segments,
      faces: () => faces,
    };
  };

  test('a triangle that stands on a slant is a face: its plane is the one its edges lie in', () => {
    const drawing = beside();
    const [low, far, high] = [corner(5, 0, 0), corner(8, 0, 0), corner(6, 2, 1)];
    expect(drawing.draw(low, far).faces.created).toHaveLength(0);
    expect(drawing.draw(far, high).faces.created).toHaveLength(0);
    const closed = drawing.draw(high, low);
    expect(closed.faces.created).toHaveLength(1);
    expect(closed.faces.created[0].edges).toHaveLength(3);
  });

  test('a pyramid on a block: each line from the apex to a corner closes a triangle with an edge of the block', () => {
    const drawing = beside();
    // A post up from the middle of the top, which joins no edge, and a line down to a corner: no loop yet.
    expect(drawing.draw(corner(0, 2, 0), APEX).faces.created).toHaveLength(0);
    expect(drawing.draw(APEX, TOP[0]).faces.created).toHaveLength(0);
    expect(drawing.segments()).toHaveLength(2);

    // The second line closes a triangle whose third side is the block's own edge, which is written with it.
    const second = drawing.draw(APEX, TOP[1]);
    expect(second.faces.created).toHaveLength(1);
    expect(second.created).toHaveLength(2);
    expect(second.created[1]).toMatchObject({ from: expect.anything(), to: expect.anything() });
    const written = second.created[1];
    expect([written.from, written.to].map(({ y }) => y)).toEqual([2, 2]);
    expect(second.faces.created[0].edges).toContain(written.id);

    expect(drawing.draw(APEX, TOP[2]).faces.created).toHaveLength(1);
    // The fourth closes two at once, each with an edge of the block of its own.
    const last = drawing.draw(APEX, TOP[3]);
    expect(last.faces.created).toHaveLength(2);
    expect(last.created).toHaveLength(3);

    // The post, four slanted lines and the four edges of the top, each written once; four triangles and no more.
    expect(drawing.segments()).toHaveLength(9);
    expect(drawing.faces()).toHaveLength(4);
    expect(drawing.faces().every(({ edges }) => edges.length === 3)).toBe(true);
    const places = drawing.segments().map(({ from, to }) =>
      [from, to]
        .map(({ x, y, z }) => `${x},${y},${z}`)
        .sort()
        .join('|'),
    );
    expect(new Set(places).size).toBe(9);
  });

  test("a line along an edge of a block is an edge there, and makes no face of the block's top or side", () => {
    const drawing = beside();
    const drawn = drawing.draw(TOP[0], TOP[1]);
    expect(drawn.created).toHaveLength(1);
    expect(drawn.faces.created).toEqual([]);
    // Drawn again it is the edge that is there.
    expect(drawing.draw(TOP[1], TOP[0]).created).toEqual([]);
    // Round the whole top: every side a solid's, so the loop is the block's own face.
    drawing.draw(TOP[1], TOP[2]);
    drawing.draw(TOP[2], TOP[3]);
    expect(drawing.draw(TOP[3], TOP[0]).faces.created).toEqual([]);
    expect(drawing.segments()).toHaveLength(4);
  });

  test('a line that lands part way along an edge of a block cuts nothing: a side has no element to cut', () => {
    const drawing = beside();
    const middle = corner(1, 2, 0);
    const first = drawing.draw(APEX, middle);
    expect(first.created).toHaveLength(1);
    expect(first.changed).toEqual([]);
    // A second line to a corner closes a triangle with the half of the block's edge between them.
    const closed = drawing.draw(APEX, TOP[0]);
    expect(closed.faces.created).toHaveLength(1);
    const half = closed.created.find(({ from, to }) => from.y === 2 && to.y === 2);
    expect([half?.from.z, half?.to.z].sort()).toEqual([0, 1]);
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
