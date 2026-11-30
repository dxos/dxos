//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Wire } from '@dxos/react-ui-canvas/3d';
import { type Scene, applyIntent } from '@dxos/scene';

import { type Chain, chainClick, chainPoints, chainStart, lineNear } from './chain.ts';

const at = (x: number, z: number): Scene.Vec3 => ({ x, y: 0, z });
const [A, B, C, D] = [at(0, 0), at(2, 0), at(0, 2), at(2, 2)];

const wire = (points: Scene.Vec3[], closed = false): Wire => ({ points, closed });

describe('a line drawn click by click', () => {
  test('the first click starts a line, and the second writes a wire of two points', () => {
    const chain = chainStart(A, {});
    expect(chain).toEqual({ end: A });
    expect(chainPoints(chain, undefined)).toEqual([A]);
    // A second click where the first was writes nothing.
    expect(chainClick(chain, undefined, A, 'wire-1')).toEqual({ chain });
    const step = chainClick(chain, undefined, B, 'wire-1');
    expect(step.chain).toEqual({ id: 'wire-1', end: B });
    expect(step.intent).toEqual({
      kind: 'create',
      element: { id: 'wire-1', kind: 'wire', props: { along: '0,0,0 2,0,0' } },
    });
  });

  test('each further click lengthens the wire, and one on its first point closes it and ends the line', () => {
    const chain: Chain = { id: 'w', end: B };
    const longer = chainClick(chain, wire([A, B]), C, 'unused');
    expect(longer.chain).toEqual({ id: 'w', end: C });
    expect(longer.intent).toEqual({
      kind: 'update',
      id: 'w',
      path: ['props'],
      value: { along: '0,0,0 2,0,0 0,0,2' },
    });
    const closed = chainClick({ id: 'w', end: C }, wire([A, B, C]), A, 'unused');
    expect(closed.chain).toBeUndefined();
    expect(closed.intent).toEqual({
      kind: 'update',
      id: 'w',
      path: ['props'],
      value: { along: '0,0,0 2,0,0 0,0,2', closed: true },
    });
  });

  test('a line of two points is not closed by a click on its first: it bounds nothing', () => {
    const chain: Chain = { id: 'w', end: B };
    expect(chainClick(chain, wire([A, B]), A, 'unused')).toEqual({ chain });
  });

  test('a line that starts on an end of an open wire goes on with that wire, from whichever end', () => {
    const wires = { w: wire([A, B, C]), shut: wire([B, C, D], true) };
    // On its last point it goes on as it was drawn.
    const onward = chainStart(C, wires);
    expect(onward).toEqual({ id: 'w', end: C });
    expect(chainPoints(onward, wires.w)).toEqual([A, B, C]);
    // On its first, it runs the other way, and the next point is written after what was its first.
    const back = chainStart(A, wires);
    expect(back).toEqual({ id: 'w', end: A });
    expect(chainPoints(back, wires.w)).toEqual([C, B, A]);
    expect(chainClick(back, wires.w, D, 'unused').intent).toMatchObject({
      value: { along: '0,0,2 2,0,0 0,0,0 2,0,2' },
    });
    // A point in its middle, or a point of a closed wire, starts a new line.
    expect(chainStart(B, wires)).toEqual({ end: B });
    expect(chainStart(D, wires)).toEqual({ end: D });
  });

  test('a line that ends on the other end of the wire it went on with closes it, whichever way it was drawn', () => {
    const open = wire([A, B, C]);
    expect(chainClick(chainStart(C, { w: open }), open, A, 'unused').intent).toMatchObject({
      value: { along: '0,0,0 2,0,0 0,0,2', closed: true },
    });
    expect(chainClick(chainStart(A, { w: open }), open, C, 'unused').intent).toMatchObject({
      value: { along: '0,0,2 2,0,0 0,0,0', closed: true },
    });
  });

  test('an undo that takes back the last point takes the line being drawn back with it', () => {
    // The chain still names the point the undone click put down; the wire no longer has it.
    const chain: Chain = { id: 'w', end: C };
    expect(chainPoints(chain, wire([A, B]))).toEqual([A, B]);
    expect(chainClick(chain, wire([A, B]), D, 'unused').intent).toMatchObject({
      value: { along: '0,0,0 2,0,0 2,0,2' },
    });
    // The wire itself undone, the line is back to one point, and the next click writes the wire again.
    expect(chainPoints({ id: 'w', end: B }, undefined)).toEqual([B]);
    expect(chainClick({ id: 'w', end: B }, undefined, C, 'wire-2').intent).toMatchObject({
      kind: 'create',
      element: { id: 'wire-2', props: { along: '2,0,0 0,0,2' } },
    });
  });

  test('the intents a triangle is drawn with take a layout to one closed wire', () => {
    let layout: Scene.LayoutRecord = { id: 'l', dim: '3d', elements: {} };
    let chain: Chain | undefined = chainStart(A, {});
    for (const point of [B, C, A]) {
      const element = chain?.id === undefined ? undefined : layout.elements[chain.id];
      const drawn =
        element?.props && typeof element.props.along === 'string' ? wire(parse(element.props.along)) : undefined;
      const step = chainClick(chain ?? { end: A }, drawn, point, 'wire-1');
      layout = step.intent ? applyIntent(layout, step.intent) : layout;
      chain = step.chain;
    }
    expect(chain).toBeUndefined();
    expect(layout.elements).toEqual({
      'wire-1': { id: 'wire-1', kind: 'wire', props: { along: '0,0,0 2,0,0 0,0,2', closed: true } },
    });
  });
});

/** The points of a wire's `along`, for the test that writes one through the reducer. */
const parse = (along: string): Scene.Vec3[] =>
  along.split(' ').map((entry) => {
    const [x, y, z] = entry.split(',').map(Number);
    return { x, y, z };
  });

describe('the line near the pointer', () => {
  // A top view at ten pixels a unit.
  const toScreen = ({ x, z }: Scene.Vec3) => ({ x: x * 10, y: z * 10 });
  const lines = [
    { id: 'open', points: [A, B, D], closed: false },
    { id: 'shut', points: [at(5, 0), at(7, 0), at(5, 2)], closed: true },
  ];

  test('a line within reach of the pointer is picked, the nearest of two, and one out of reach is not', () => {
    expect(lineNear(lines, { x: 10, y: 4 }, toScreen)).toBe('open');
    expect(lineNear(lines, { x: 10, y: 8 }, toScreen)).toBeUndefined();
    // Beside the open line's end and the closed one's corner: the closed one is nearer.
    expect(lineNear(lines, { x: 46, y: 1 }, toScreen, 30)).toBe('shut');
  });

  test('a closed line is picked along the segment that closes it, an open one is not', () => {
    // The closing segment of the closed line runs from (5,2) back to (5,0).
    expect(lineNear(lines, { x: 48, y: 10 }, toScreen)).toBe('shut');
    // The open line does not run from its last point back to its first.
    expect(lineNear(lines, { x: 10, y: 10 }, toScreen)).toBeUndefined();
  });

  test('a segment with an end behind the camera is left out', () => {
    const blind = (point: Scene.Vec3) => (point.x > 1 ? undefined : toScreen(point));
    expect(lineNear(lines, { x: 10, y: 1 }, blind)).toBeUndefined();
  });
});
