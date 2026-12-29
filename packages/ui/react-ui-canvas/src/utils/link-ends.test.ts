//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  drawnLinkEnds,
  endMarker,
  grooveBounds,
  grooveHeads,
  grooveTrim,
  linkEndAt,
  markerFrame,
  markerTrim,
  trimPath,
  withEndMarker,
} from './link-ends.ts';
import { flattenPath } from './path.ts';

/** How far a mitred tip reaches past its vertex, for arms at the ends' half-angle. */
const miter = (width: number) => width / 2 / Math.sin(Math.atan2(5, 10));

describe("a link end's marker", () => {
  test('the source end is the tail marker and the target end the head marker', ({ expect }) => {
    const ends = { tail: 'circle', head: 'arrow' } as const;
    expect(endMarker(ends, 'source')).toBe('circle');
    expect(endMarker(ends, 'target')).toBe('arrow');
    expect(endMarker(undefined, 'target')).toBeUndefined();
  });

  test('setting one end keeps the other, and clearing one drops only it', ({ expect }) => {
    expect(withEndMarker(undefined, 'target', 'arrow')).toEqual({ head: 'arrow' });
    expect(withEndMarker({ head: 'arrow' }, 'source', 'triangle')).toEqual({ tail: 'triangle', head: 'arrow' });
    expect(withEndMarker({ tail: 'circle', head: 'arrow' }, 'target', undefined)).toEqual({ tail: 'circle' });
    expect(withEndMarker({ head: 'arrow' }, 'target', undefined)).toEqual({});
  });

  test('a link drawn takes the markers last set, and before any were an arrow where it has a direction', ({
    expect,
  }) => {
    expect(drawnLinkEnds(undefined, false)).toBeUndefined();
    expect(drawnLinkEnds(undefined, true)).toEqual({ head: 'arrow' });
    expect(drawnLinkEnds({ tail: 'circle' }, true)).toEqual({ tail: 'circle' });
    // Markers cleared are a choice too: the next link has none, directed or not.
    expect(drawnLinkEnds({}, true)).toBeUndefined();
  });
});

describe('the link end at a point', () => {
  const links = [
    { link: 'one', source: { x: 0, y: 0 }, target: { x: 100, y: 0 } },
    { link: 'two', source: { x: 100, y: 4 }, target: { x: 100, y: 200 } },
  ];

  test('a point within reach of an end is on it, and one further off is on none', ({ expect }) => {
    expect(linkEndAt(links, { x: 6, y: 8 }, 10)).toEqual({ link: 'one', end: 'source' });
    expect(linkEndAt(links, { x: 100, y: 190 }, 10)).toEqual({ link: 'two', end: 'target' });
    expect(linkEndAt(links, { x: 50, y: 0 }, 10)).toBeUndefined();
  });

  test('the nearest end wins, and the earlier link where two are as near', ({ expect }) => {
    expect(linkEndAt(links, { x: 100, y: 3 }, 10)).toEqual({ link: 'two', end: 'source' });
    expect(linkEndAt(links, { x: 100, y: 2 }, 10)).toEqual({ link: 'one', end: 'target' });
    // A short link's ends are both in reach of a press between them.
    expect(linkEndAt([{ link: 'short', source: { x: 0, y: 0 }, target: { x: 12, y: 0 } }], { x: 8, y: 0 }, 10)).toEqual(
      { link: 'short', end: 'target' },
    );
  });
});

describe('marker ends', () => {
  test("a pointed marker's mitred tip and a circle's far side are at the anchor, at any stroke", ({ expect }) => {
    for (const stroke of [1, 2, 6]) {
      const arrow = markerFrame('arrow', 16, stroke);
      // The vertex is at 10 view units; the mitre reaches past it to the anchor.
      expect((arrow.refX - 10) * (arrow.size / arrow.view)).toBeCloseTo(miter(stroke));
      expect(markerFrame('triangle', 16, stroke).refX).toBe(arrow.refX);
      const circle = markerFrame('circle', 16, stroke);
      // The ring's outer edge: radius 4 about 5, and half the stroke.
      expect((circle.refX - 9) * (circle.size / circle.view)).toBeCloseTo(stroke / 2);
    }
  });

  test("the line stops where its edges meet the arrow's arms, whatever its width", ({ expect }) => {
    const tan = Math.tan(Math.atan2(5, 10));
    for (const width of [2, 8, 12]) {
      const trim = markerTrim('arrow', 16, 2, { width, round: false });
      // The inner vertex is two mitres back; the line's corner lies on the arm's inner edge.
      expect((trim - miter(2) * 2) * tan).toBeCloseTo(width / 2);
      // A round cap stops a further half width back, so it does not reach past the corners.
      expect(markerTrim('arrow', 16, 2, { width, round: true })).toBeCloseTo(trim + width / 2);
    }
    // Hollow ends cover the line from their base or centre on.
    const triangle = markerFrame('triangle', 16, 2);
    expect(markerTrim('triangle', 16, 2, { width: 8, round: false })).toBeCloseTo(miter(2) + triangle.size * (10 / 12));
    const circle = markerFrame('circle', 16, 2);
    expect(markerTrim('circle', 16, 2, { width: 8, round: true })).toBeCloseTo(circle.size * (4 / 10) + 1);
  });

  test("a crow's foot's toes reach the anchor, and the line runs on between them", ({ expect }) => {
    for (const box of [16, 8]) {
      for (const stroke of [1, 2, 6]) {
        const foot = markerFrame('crowsfoot', box, stroke);
        // The toes end at 10 view units; their round caps reach half a stroke past, to the anchor.
        expect((foot.refX - 10) * (foot.size / foot.view)).toBeCloseTo(stroke / 2);
        expect(foot.size).toBe(markerFrame('arrow', box, stroke).size);
      }
    }
    expect(markerTrim('crowsfoot', 16, 2, { width: 8, round: false })).toBe(0);
    expect(markerTrim('crowsfoot', 16, 2, { width: 8, round: true })).toBe(0);
  });
});

describe('groove heads', () => {
  const corners = (path: string) => flattenPath(path)[0];

  test("an arrow's mitred tip is at the end and the track stops at its vertex, pointing along the arrival", ({
    expect,
  }) => {
    // Arriving left to right at (100, 0), as a smart link's last straight run does.
    const path = 'M 0 40 L 50 40 Q 60 40, 60 30 L 60 0 L 100 0';
    const [upper, vertex, lower] = corners(grooveHeads(path, { head: 'arrow' }, 8, 16).outline);
    expect(vertex.x + miter(8)).toBeCloseTo(100);
    expect(vertex.y).toBeCloseTo(0);
    expect(upper.x).toBeLessThan(vertex.x);
    expect(upper.y).toBeCloseTo(-lower.y);
    expect(grooveTrim('arrow', 8, 16)).toBeCloseTo(miter(8));
  });

  test('a tail head points back along the route', ({ expect }) => {
    const [, vertex] = corners(grooveHeads('M 0 0 L 0 100', { tail: 'arrow' }, 8, 16).outline);
    expect(vertex.x).toBeCloseTo(0);
    expect(vertex.y).toBeCloseTo(miter(8));
  });

  test("a ring's far side is at the end, and the track stops at its near side", ({ expect }) => {
    const head = grooveHeads('M 0 0 L 100 0', { head: 'circle' }, 8, 16).outline;
    // Radius 12 about 84: its outer edge, half the channel out, is at the end; its near side at 72.
    expect(head).toContain('A 12 12');
    expect(head.startsWith('M 72 0')).toBe(true);
    expect(100 - grooveTrim('circle', 8, 16)).toBeCloseTo(72);
  });

  test("a crow's foot opens onto the end: its toes are there, its vertex back along the route, and the track runs on", ({
    expect,
  }) => {
    const head = grooveHeads('M 0 0 L 100 0', { head: 'crowsfoot' }, 8, 16);
    const [upper, vertex, lower] = corners(head.outline);
    // The toes' caps, half the channel out, reach the end; the vertex is a head's length back, on the route.
    expect(upper.x + 4).toBeCloseTo(100);
    expect(lower.x).toBeCloseTo(upper.x);
    expect(upper.y).toBeCloseTo(-lower.y);
    // Each toe spreads three quarters of the foot's length from the route.
    expect(Math.abs(upper.y)).toBeCloseTo((upper.x - vertex.x) * 0.75);
    expect(vertex.y).toBeCloseTo(0);
    expect(vertex.x).toBeLessThan(upper.x);
    expect(head.hollow).toBe('');
    expect(grooveTrim('crowsfoot', 8, 16)).toBeCloseTo(4);
    // At the tail, the toes are at the route's first point.
    const [first] = corners(grooveHeads('M 0 0 L 0 100', { tail: 'crowsfoot' }, 8, 16).outline);
    expect(first.y).toBeCloseTo(4);
  });

  test('a degenerate route draws no heads', ({ expect }) => {
    expect(grooveHeads('M 5 5', { head: 'arrow' }, 8, 16)).toEqual({ outline: '', hollow: '', solid: '' });
    expect(grooveHeads('M 5 5 L 5 5', { head: 'arrow' }, 8, 16)).toEqual({ outline: '', hollow: '', solid: '' });
  });

  test("a hollow head's inside is its own outline, so the track stops at its base and the hollow shows the ground", ({
    expect,
  }) => {
    const triangle = grooveHeads('M 0 0 L 100 0', { head: 'triangle' }, 8, 16);
    expect(triangle.hollow).toBe(triangle.outline);
    // The track's cap ends on the base, inside the hollow it is cut from.
    const [tip, upper, lower] = corners(triangle.hollow);
    expect(tip.x + miter(8)).toBeCloseTo(100);
    expect(upper.x).toBeCloseTo(100 - grooveTrim('triangle', 8, 16));
    expect(lower.x).toBeCloseTo(upper.x);
    const ring = grooveHeads('M 0 0 L 100 0', { head: 'circle' }, 8, 16);
    expect(ring.hollow).toBe(ring.outline);
  });

  test("a filled diamond's inside is solid, and a hollow one's shows the ground", ({ expect }) => {
    const filled = grooveHeads('M 0 0 L 100 0', { head: 'diamond-filled' }, 8, 16);
    expect(filled.solid).toBe(filled.outline);
    expect(filled.hollow).toBe('');
    const hollow = grooveHeads('M 0 0 L 100 0', { head: 'diamond' }, 8, 16);
    expect(hollow.hollow).toBe(hollow.outline);
    expect(hollow.solid).toBe('');
  });

  test('an open arrow has no hollow, and only hollow ends are cut from the track', ({ expect }) => {
    expect(grooveHeads('M 0 0 L 100 0', { head: 'arrow' }, 8, 16).hollow).toBe('');
    const both = grooveHeads('M 0 0 L 100 0', { tail: 'arrow', head: 'triangle' }, 8, 16);
    expect(flattenPath(both.hollow)).toHaveLength(1);
  });

  test("a groove's mask region holds its route and its heads", ({ expect }) => {
    const bounds = grooveBounds('M 0 0 L 100 0', 8, 16);
    expect(bounds.x).toBeLessThanOrEqual(-24);
    expect(bounds.x + bounds.width).toBeGreaterThanOrEqual(124);
    expect(bounds.y).toBeLessThanOrEqual(-24);
    expect(bounds.y + bounds.height).toBeGreaterThanOrEqual(24);
  });
});

describe('trimPath', () => {
  test('cuts a straight route by the given lengths at each end', ({ expect }) => {
    expect(trimPath('M 0 0 L 100 0', 10, 25)).toBe('M 10 0 L 75 0');
    expect(trimPath('M 0 0 L 100 0', 0, 0)).toBe('M 0 0 L 100 0');
  });

  test("cuts into a smart link's rounded corner and past whole segments, keeping the curve", ({ expect }) => {
    // 50 across, a corner of radius 10, then 30 down.
    const path = 'M 0 0 L 40 0 Q 50 0, 50 10 L 50 40';
    const trimmed = trimPath(path, 0, 35);
    expect(trimmed).toMatch(/^M 0 0 L 40 0 Q /);
    const end = corners(trimmed).at(-1);
    expect(end?.x).toBeGreaterThan(40);
    expect(end?.y).toBeGreaterThan(0);
    expect(end?.y).toBeLessThan(10);
  });

  test('cuts a curve along its length, ending on it', ({ expect }) => {
    const path = 'M 0 0 C 50 0, 50 100, 100 100';
    const points = flattenPath(path)[0];
    const trimmed = trimPath(path, 0, 20);
    expect(trimmed.startsWith('M 0 0 C ')).toBe(true);
    const end = corners(trimmed).at(-1);
    // The end is still on the curve, about 20 back from its end.
    const nearest = Math.min(...points.map((point) => Math.hypot(point.x - (end?.x ?? 0), point.y - (end?.y ?? 0))));
    expect(nearest).toBeLessThan(5);
    expect(Math.hypot(100 - (end?.x ?? 0), 100 - (end?.y ?? 0))).toBeCloseTo(20, 0);
  });

  test('leaves nothing when the ends meet', ({ expect }) => {
    expect(trimPath('M 0 0 L 10 0', 6, 6)).toBe('');
  });

  const corners = (path: string) => flattenPath(path)[0];
});
