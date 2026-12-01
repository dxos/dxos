//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  type Ring,
  angleBetween,
  angleOf,
  arcAngles,
  arcPath,
  arcStep,
  clampCentre,
  hitTest,
  isStrokeCommitted,
  nearestSlot,
  normalizeAngle,
  pointAt,
  ringAngles,
  ringRadius,
  slotAngles,
  slotSpan,
  stepSlot,
  wedgePath,
  withinArc,
} from './geometry.ts';

const centre = { x: 100, y: 100 };

describe('RadialMenu geometry', () => {
  test('angleOf: 0 is up and angles grow clockwise', ({ expect }) => {
    expect(angleOf(centre, { x: 100, y: 0 })).toBeCloseTo(0);
    expect(angleOf(centre, { x: 200, y: 100 })).toBeCloseTo(90);
    expect(angleOf(centre, { x: 100, y: 200 })).toBeCloseTo(180);
    expect(angleOf(centre, { x: 0, y: 100 })).toBeCloseTo(270);
    expect(angleOf(centre, { x: 150, y: 50 })).toBeCloseTo(45);
  });

  test('pointAt inverts angleOf', ({ expect }) => {
    for (const angle of [0, 30, 135, 200, 315]) {
      expect(angleOf(centre, pointAt(centre, angle, 50))).toBeCloseTo(angle);
    }
  });

  test('normalizeAngle and angleBetween wrap around 360', ({ expect }) => {
    expect(normalizeAngle(-90)).toBe(270);
    expect(normalizeAngle(720)).toBe(0);
    expect(angleBetween(350, 10)).toBe(20);
    expect(angleBetween(10, 350)).toBe(20);
    expect(angleBetween(0, 180)).toBe(180);
  });

  test('slotAngles: a root ring starts at the top', ({ expect }) => {
    expect(slotAngles(0)).toEqual([]);
    expect(slotAngles(4)).toEqual([0, 90, 180, 270]);
    expect(slotAngles(8)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
  });

  test('ringAngles: even with none fixed; fixed items keep their angle, the rest fill the gaps clockwise', ({
    expect,
  }) => {
    expect(ringAngles([undefined, undefined, undefined, undefined])).toEqual([0, 90, 180, 270]);
    expect(ringAngles([0, 90, 180, 270])).toEqual([0, 90, 180, 270]);
    // Dropping an item leaves the others where they were.
    expect(ringAngles([0, 180, 270])).toEqual([0, 180, 270]);
    expect(ringAngles([0, undefined, 180, undefined])).toEqual([0, 90, 180, 270]);
    expect(ringAngles([90, undefined, undefined])).toEqual([90, 210, 330]);
    // Free items before the first fixed one fill the gap that wraps through 0.
    expect(ringAngles([undefined, 90, 180])).toEqual([315, 90, 180]);
  });

  test("slotSpan: towards each neighbour half the gap, capped at half an even step; a wide gap is no slot's", ({
    expect,
  }) => {
    expect(slotSpan([0], 0)).toEqual([-180, 180]);
    expect(slotSpan([0, 90, 180, 270], 1)).toEqual([45, 135]);
    // Fixed angles 40° apart with the top left free: Undo at 40° owns 20°–60°, not the empty slot at 0°.
    const fixed = [40, 80, 120, 160, 200, 240, 280, 320];
    expect(slotSpan(fixed, 0)).toEqual([17.5, 60]);
    const rings: Ring[] = [{ angles: fixed, radius: 56 }];
    expect(hitTest(centre, pointAt(centre, 0, 56), rings)).toEqual({ kind: 'gap' });
    expect(hitTest(centre, pointAt(centre, 45, 56), rings)).toMatchObject({ kind: 'slot', index: 0 });
  });

  test('arcAngles: items centred on the parent direction, clockwise, wrapping through 0', ({ expect }) => {
    expect(arcAngles(90, 3, 20)).toEqual([70, 90, 110]);
    expect(arcAngles(0, 2, 20)).toEqual([350, 10]);
    expect(arcAngles(180, 1, 20)).toEqual([180]);
  });

  test('arcStep keeps the same spacing along every arc', ({ expect }) => {
    expect(arcStep(144, 55)).toBeCloseTo(21.9, 1);
    // Twice as far out, half the angle: the same 55px between neighbours.
    expect(arcStep(288, 55)).toBeCloseTo(arcStep(144, 55) / 2);
    expect(ringRadius(0)).toBe(56);
    expect(ringRadius(2)).toBe(152);
  });

  test('nearestSlot: each slot owns the wedge to the midpoints', ({ expect }) => {
    const angles = slotAngles(4);
    expect(nearestSlot(0, angles)).toBe(0);
    expect(nearestSlot(44, angles)).toBe(0);
    expect(nearestSlot(46, angles)).toBe(1);
    expect(nearestSlot(359, angles)).toBe(0);
    expect(nearestSlot(316, angles)).toBe(0);
    expect(nearestSlot(314, angles)).toBe(3);
    expect(nearestSlot(10, [])).toBeUndefined();
  });

  test('hitTest: the dead zone points at the centre', ({ expect }) => {
    const rings: Ring[] = [{ angles: slotAngles(4), radius: 84 }];
    expect(hitTest(centre, { x: 110, y: 110 }, rings)).toEqual({ kind: 'centre' });
    expect(hitTest(centre, { x: 100, y: 40 }, rings)).toEqual({ kind: 'slot', ring: 0, index: 0, distance: 60 });
    expect(hitTest(centre, { x: 100, y: 300 }, rings)).toMatchObject({ kind: 'slot', ring: 0, index: 2 });
    expect(hitTest(centre, { x: 100, y: 40 }, rings, { deadZone: 80 })).toEqual({ kind: 'centre' });
    expect(hitTest(centre, { x: 100, y: 40 }, [])).toEqual({ kind: 'centre' });
  });

  test('hitTest: an arc takes its band and span, the inner ring the rest', ({ expect }) => {
    // The inner ring's right slot (90°) opened an arc of three at 144px: 70°, 90°, 110°.
    const arc: Ring = { angles: arcAngles(90, 3, 20), radius: 144, step: 20, angle: 90 };
    const rings: Ring[] = [{ angles: slotAngles(4), radius: 84 }, arc];
    const at = (angle: number, reach: number) => pointAt(centre, angle, reach);
    // Short of the band (halfway, 114px) the inner ring answers.
    expect(hitTest(centre, at(70, 100), rings)).toMatchObject({ ring: 0, index: 1 });
    // In the band, within the span (60°–120°), the arc answers.
    expect(hitTest(centre, at(72, 120), rings)).toMatchObject({ ring: 1, index: 0 });
    expect(hitTest(centre, at(108, 400), rings)).toMatchObject({ ring: 1, index: 2 });
    // In the band but outside the span, the inner ring answers.
    expect(hitTest(centre, at(130, 144), rings)).toMatchObject({ ring: 0, index: 1 });
    expect(hitTest(centre, at(200, 144), rings)).toMatchObject({ ring: 0, index: 2 });
  });

  test('hitTest: the outermost arc wins where arcs overlap', ({ expect }) => {
    const rings: Ring[] = [
      { angles: slotAngles(4), radius: 84 },
      { angles: arcAngles(0, 3, 20), radius: 144, step: 20, angle: 0 },
      { angles: arcAngles(20, 2, 10), radius: 204, step: 10, angle: 20 },
    ];
    expect(hitTest(centre, pointAt(centre, 25, 200), rings)).toMatchObject({ ring: 2, index: 1 });
    expect(hitTest(centre, pointAt(centre, 340, 200), rings)).toMatchObject({ ring: 1, index: 0 });
    expect(hitTest(centre, pointAt(centre, 0, 150), rings)).toMatchObject({ ring: 1, index: 1 });
  });

  test('hitTest: with a bound, beyond the answering ring points outside', ({ expect }) => {
    const arc: Ring = { angles: arcAngles(90, 3, 20), radius: 144, step: 20, angle: 90 };
    const rings: Ring[] = [{ angles: slotAngles(4), radius: 84 }, arc];
    const at = (angle: number, reach: number) => pointAt(centre, angle, reach);
    // The inner ring reaches 114px, the arc 174px within its span.
    expect(hitTest(centre, at(180, 110), rings, undefined, 30)).toMatchObject({ ring: 0, index: 2 });
    expect(hitTest(centre, at(180, 120), rings, undefined, 30)).toEqual({ kind: 'outside' });
    expect(hitTest(centre, at(90, 170), rings, undefined, 30)).toMatchObject({ ring: 1, index: 1 });
    expect(hitTest(centre, at(90, 180), rings, undefined, 30)).toEqual({ kind: 'outside' });
    // The gap between the ring and an arc beyond it belongs to the ring, not outside.
    const spaced: Ring[] = [
      { angles: slotAngles(4), radius: 84 },
      { ...arc, radius: 152 },
    ];
    expect(hitTest(centre, at(90, 116), spaced, undefined, 30)).toMatchObject({ ring: 0, index: 1 });
    expect(hitTest(centre, at(90, 120), spaced, undefined, 30)).toMatchObject({ ring: 1, index: 1 });
    expect(hitTest(centre, at(180, 116), spaced, undefined, 30)).toEqual({ kind: 'outside' });
    // Unbounded, a stroke picks by direction however far out.
    expect(hitTest(centre, at(180, 400), rings)).toMatchObject({ ring: 0, index: 2 });
  });

  test('withinArc spans the items plus half a step each side; a full ring holds every angle', ({ expect }) => {
    const arc: Ring = { angles: arcAngles(0, 3, 20), radius: 144, step: 20, angle: 0 };
    expect(withinArc(330, arc)).toBe(true);
    expect(withinArc(329, arc)).toBe(false);
    expect(withinArc(30, arc)).toBe(true);
    expect(withinArc(180, { angles: slotAngles(4), radius: 84 })).toBe(true);
  });

  test('isStrokeCommitted: past the dead zone plus the stroke length', ({ expect }) => {
    expect(isStrokeCommitted(75)).toBe(false);
    expect(isStrokeCommitted(76)).toBe(true);
    expect(isStrokeCommitted(30, { deadZone: 10, strokeLength: 20 })).toBe(true);
  });

  test('stepSlot: clockwise and anticlockwise, wrapping round', ({ expect }) => {
    expect(stepSlot(-1, 4, 1)).toBe(0);
    expect(stepSlot(-1, 4, -1)).toBe(3);
    expect(stepSlot(3, 4, 1)).toBe(0);
    expect(stepSlot(0, 4, -1)).toBe(3);
    expect(stepSlot(1, 4, 1)).toBe(2);
    expect(stepSlot(0, 0, 1)).toBeUndefined();
  });

  test('stepSlot: passes over slots that cannot be selected', ({ expect }) => {
    const enabled = (index: number) => index !== 1;
    expect(stepSlot(0, 4, 1, enabled)).toBe(2);
    expect(stepSlot(2, 4, -1, enabled)).toBe(0);
    expect(stepSlot(-1, 2, 1, () => false)).toBeUndefined();
  });

  test('stepSlot: an arc stops at its ends', ({ expect }) => {
    expect(stepSlot(2, 3, 1, undefined, false)).toBeUndefined();
    expect(stepSlot(0, 3, -1, undefined, false)).toBeUndefined();
    expect(stepSlot(-1, 3, -1, undefined, false)).toBe(2);
    expect(stepSlot(0, 3, 1, (index) => index !== 1, false)).toBe(2);
  });

  test('arcPath runs clockwise between the two angles', ({ expect }) => {
    expect(arcPath(0, 90, 10)).toMatch(/^M 0\.00 -10\.00 A 10 10 0 0 1 10\.00 -?0\.00$/);
    expect(arcPath(350, 10, 10)).toMatch(/ 0 0 1 /);
    expect(arcPath(0, 270, 10)).toMatch(/ 0 1 1 /);
  });

  test("wedgePath: a lone item's wedge is the whole annulus, drawn as half circles", ({ expect }) => {
    const path = wedgePath(0, 360, 10, 20);
    expect(path.match(/A /g)).toHaveLength(4);
    expect(path).toMatch(
      /^M 0\.00 -20\.00 A 20 20 0 1 1 -?0\.00 20\.00 A 20 20 0 1 1 0\.00 -20\.00 Z M 0\.00 -10\.00 A 10 10 0 1 0 /,
    );
    expect(wedgePath(-45, 45, 10, 20).match(/A /g)).toHaveLength(2);
  });

  test('clampCentre keeps the ring inside the viewport', ({ expect }) => {
    expect(clampCentre({ x: 5, y: 500 }, 400, 300, 100)).toEqual({ x: 100, y: 200 });
    expect(clampCentre({ x: 200, y: 150 }, 400, 300, 100)).toEqual({ x: 200, y: 150 });
  });
});
