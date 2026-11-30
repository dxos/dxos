//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Segment, type Sketch, edgeElement, sketchOf } from '@dxos/react-ui-canvas/3d';
import { type LayoutIntent, type Scene, applyIntent } from '@dxos/scene';

import { type Chain, chainClick, chainNow, drawnIntent, liesOnEdge, lineNear, namer, onEdge } from './chain.ts';

const UP: Scene.Vec3 = { x: 0, y: 1, z: 0 };
const at = (x: number, z: number): Scene.Vec3 => ({ x, y: 0, z });

/** A layout drawn in click by click, as the editor draws it: each click's intent applied, the sketch read back. */
const drawing = () => {
  let layout: Scene.LayoutRecord = { id: 'l', dim: '3d', elements: {} };
  let chain: Chain | undefined;
  const sketch = (): Sketch =>
    sketchOf(
      Object.fromEntries(
        Object.entries(layout.dim === '3d' ? layout.elements : {}).map(([id, element]) => [
          id,
          { ...element, kind: element.kind ?? 'cube' },
        ]),
      ),
    );
  const intents: (LayoutIntent | undefined)[] = [];
  return {
    click: (point: Scene.Vec3) => {
      const current = chain;
      if (!current) {
        chain = { points: [point], made: [] };
        return;
      }
      const stepped = chainClick({
        chain: current,
        sketch: sketch(),
        point,
        normal: UP,
        nextId: namer(layout.elements),
      });
      const intent = stepped.drawn && drawnIntent(stepped.drawn, layout.dim === '3d' ? layout.elements : {});
      intents.push(intent);
      layout = intent ? applyIntent(layout, intent) : layout;
      // As the editor does when the layout changes: the line being drawn is read against it.
      chain = stepped.chain && chainNow(stepped.chain, layout.elements);
    },
    end: () => {
      chain = undefined;
    },
    apply: (intent: LayoutIntent) => {
      layout = applyIntent(layout, intent);
    },
    set: (next: Scene.LayoutRecord) => {
      layout = next;
      chain = chain && chainNow(chain, layout.elements);
    },
    layout: () => layout,
    chain: () => chain,
    intents: () => intents,
    kinds: (kind: string) =>
      Object.values(layout.elements)
        .filter((element) => element.kind === kind)
        .map(({ id }) => id),
    edgesOf: (id: string) =>
      String(layout.elements[id]?.props?.edges ?? '')
        .split(' ')
        .sort(),
  };
};

describe('drawing a line click by click', () => {
  test('the first click draws nothing; each one after draws an edge, and the one that closes a loop a face', () => {
    const sheet = drawing();
    sheet.click(at(0, 0));
    expect(sheet.kinds('edge')).toEqual([]);
    sheet.click(at(4, 0));
    sheet.click(at(4, 2));
    sheet.click(at(0, 2));
    expect(sheet.kinds('edge')).toEqual(['edge-1', 'edge-2', 'edge-3']);
    expect(sheet.kinds('face')).toEqual([]);
    expect(sheet.chain()?.points).toHaveLength(4);
    sheet.click(at(0, 0));
    expect(sheet.kinds('edge')).toEqual(['edge-1', 'edge-2', 'edge-3', 'edge-4']);
    expect(sheet.kinds('face')).toEqual(['face-1']);
    expect(sheet.edgesOf('face-1')).toEqual(['edge-1', 'edge-2', 'edge-3', 'edge-4']);
    // The face ended the line, and its click was one intent: an edge and a face created together.
    expect(sheet.chain()).toBeUndefined();
    expect(sheet.intents().at(-1)).toMatchObject({ kind: 'batch', intents: [{ kind: 'create' }, { kind: 'create' }] });
    // A click that only lengthens the line is one create.
    expect(sheet.intents()[0]).toMatchObject({ kind: 'create', element: { id: 'edge-1', kind: 'edge' } });
  });

  test('a click where the next segment starts draws nothing and leaves the line as it is', () => {
    const sheet = drawing();
    sheet.click(at(0, 0));
    sheet.click(at(2, 0));
    sheet.click(at(2, 0));
    expect(sheet.kinds('edge')).toEqual(['edge-1']);
    expect(sheet.chain()?.points).toHaveLength(2);
  });

  test('deleting a side takes the face and leaves three edges; deleting the face leaves all four', () => {
    const sheet = drawing();
    [at(0, 0), at(4, 0), at(4, 2), at(0, 2), at(0, 0)].forEach(sheet.click);
    const whole = sheet.layout();
    sheet.apply({ kind: 'delete', ids: ['edge-2'] });
    expect(sheet.kinds('edge')).toEqual(['edge-1', 'edge-3', 'edge-4']);
    expect(sheet.kinds('face')).toEqual([]);
    sheet.set(whole);
    sheet.apply({ kind: 'delete', ids: ['face-1'] });
    expect(sheet.kinds('edge')).toHaveLength(4);
    expect(sheet.kinds('face')).toEqual([]);
    // A line drawn elsewhere afterwards does not bring the face back.
    sheet.end();
    [at(6, 0), at(8, 0), at(8, 2)].forEach(sheet.click);
    expect(sheet.kinds('face')).toEqual([]);
  });

  test('a line corner to corner makes two triangles of a rectangle, in one intent', () => {
    const sheet = drawing();
    [at(0, 0), at(4, 0), at(4, 2), at(0, 2), at(0, 0)].forEach(sheet.click);
    sheet.click(at(0, 0));
    sheet.click(at(4, 2));
    expect(sheet.kinds('face')).toEqual(['face-2', 'face-3']);
    expect(sheet.edgesOf('face-2').length + sheet.edgesOf('face-3').length).toBe(6);
    expect(sheet.kinds('edge')).toHaveLength(5);
    const last = sheet.intents().at(-1);
    expect(last?.kind === 'batch' && last.intents.map(({ kind }) => kind)).toEqual([
      'create',
      'delete',
      'create',
      'create',
    ]);
  });

  test('a second rectangle against a side shares that edge with the first', () => {
    const sheet = drawing();
    [at(0, 0), at(2, 0), at(2, 2), at(0, 2), at(0, 0)].forEach(sheet.click);
    [at(2, 0), at(4, 0), at(4, 2), at(2, 2)].forEach(sheet.click);
    expect(sheet.kinds('edge')).toHaveLength(7);
    expect(sheet.kinds('face')).toEqual(['face-1', 'face-2']);
    const shared = sheet.edgesOf('face-1').filter((edge) => sheet.edgesOf('face-2').includes(edge));
    expect(shared).toEqual(['edge-2']);
  });

  test('a line that ends on the inside of an edge cuts it, and the cut edge is written about its new middle', () => {
    const sheet = drawing();
    [at(0, 0), at(4, 0), at(4, 2), at(0, 2), at(0, 0)].forEach(sheet.click);
    // From below the rectangle up to the middle of its bottom side.
    sheet.click(at(2, -2));
    sheet.click(at(2, 0));
    const elements = sheet.layout().elements;
    // The bottom side is now from the corner to the cut, the rest of it a new edge, and the face names both.
    expect(elements['edge-1']).toEqual(edgeElement('edge-1', at(0, 0), at(2, 0)));
    expect(sheet.kinds('edge')).toHaveLength(6);
    expect(sheet.edgesOf('face-1')).toHaveLength(5);
    expect(sheet.kinds('face')).toEqual(['face-1']);
  });

  test('a click an undo took back is taken off the line, so the next segment starts a point earlier', () => {
    const sheet = drawing();
    sheet.click(at(0, 0));
    sheet.click(at(2, 0));
    const one = sheet.layout();
    sheet.click(at(2, 2));
    expect(sheet.chain()?.points).toHaveLength(3);
    // Undo: the layout is as it was before the second segment.
    sheet.set(one);
    sheet.click(at(0, 2));
    expect(sheet.chain()?.points).toEqual([at(0, 0), at(2, 0), at(0, 2)]);
    expect(sheet.kinds('edge')).toEqual(['edge-1', 'edge-2']);
    // Every click undone: the line is back at its first point.
    const landed = (ids: string[]) => ({ ids, landed: true });
    const chain: Chain = { points: [at(0, 0), at(1, 0), at(2, 0)], made: [landed(['a']), landed(['b'])] };
    expect(chainNow(chain, {})).toEqual({ points: [at(0, 0)], made: [] });
    expect(chainNow(chain, { a: {}, b: {} })).toBe(chain);
    // A click the layout has not caught up with is left: its edges are not there yet, which is no undo.
    const fresh: Chain = { points: [at(0, 0), at(1, 0)], made: [{ ids: ['a'], landed: false }] };
    expect(chainNow(fresh, {})).toBe(fresh);
    expect(chainNow(fresh, { a: {} })).toEqual({ points: fresh.points, made: [landed(['a'])] });
    // A click that drew no edge of its own, along one already there, is not taken for undone.
    const along: Chain = { points: [at(0, 0), at(1, 0)], made: [landed([])] };
    expect(chainNow(along, {})).toBe(along);
  });

  test('names are given once each, past those the layout has', () => {
    const next = namer({ 'edge-1': {}, 'face-2': {} });
    expect([next('edge'), next('edge'), next('face'), next('face')]).toEqual(['edge-2', 'edge-3', 'face-1', 'face-3']);
  });
});

describe('what a line is near', () => {
  // A camera looking straight down: a world unit is 100px.
  const toScreen = (point: Scene.Vec3) => ({ x: point.x * 100, y: point.z * 100 });
  const segments: Segment[] = [
    { id: 'a', from: at(0, 0), to: at(2, 0) },
    { id: 'b', from: at(2, 0), to: at(2, 2) },
  ];

  test('a click within reach of an edge picks the nearest one, and one beyond it none', () => {
    expect(lineNear(segments, { x: 100, y: 4 }, toScreen)).toBe('a');
    expect(lineNear(segments, { x: 197, y: 100 }, toScreen)).toBe('b');
    expect(lineNear(segments, { x: 100, y: 10 }, toScreen)).toBeUndefined();
    // Past its end an edge is as far as its end is.
    expect(lineNear(segments, { x: 205, y: 205 }, toScreen)).toBeUndefined();
    expect(lineNear(segments, { x: 100, y: 4 }, () => undefined)).toBeUndefined();
  });

  test("a line's point is held on the edge the pointer is on, at the place nearest it", () => {
    expect(onEdge(segments, { x: 0.7, y: 0, z: 0.03 }, { x: 70, y: 3 }, toScreen, 6)).toEqual(at(0.7, 0));
    expect(onEdge(segments, { x: 0.7, y: 0, z: 0.5 }, { x: 70, y: 50 }, toScreen, 6)).toBeUndefined();
    expect(liesOnEdge(segments, at(1.25, 0))).toBe(true);
    expect(liesOnEdge(segments, at(2, 2))).toBe(true);
    expect(liesOnEdge(segments, at(1.25, 0.01))).toBe(false);
  });
});
