//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  angleBetween,
  angleOf,
  clampCentre,
  hitTest,
  isStrokeCommitted,
  nearestSlot,
  normalizeAngle,
  pointAt,
  slotAngles,
  stepSlot,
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

  test('slotAngles: a submenu puts its parent first and its items clockwise after it', ({ expect }) => {
    // Entered by a stroke going right: the parent points back left.
    expect(slotAngles(3, 270)).toEqual([270, 0, 90, 180]);
    expect(slotAngles(1, 90)).toEqual([90, 270]);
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
    const angles = slotAngles(4);
    expect(hitTest(centre, { x: 110, y: 110 }, angles)).toEqual({ kind: 'centre' });
    expect(hitTest(centre, { x: 100, y: 40 }, angles)).toEqual({ kind: 'slot', index: 0, distance: 60 });
    expect(hitTest(centre, { x: 100, y: 300 }, angles)).toMatchObject({ kind: 'slot', index: 2 });
    expect(hitTest(centre, { x: 100, y: 40 }, angles, { deadZone: 80 })).toEqual({ kind: 'centre' });
  });

  test('isStrokeCommitted: past the dead zone plus the stroke length', ({ expect }) => {
    expect(isStrokeCommitted(99)).toBe(false);
    expect(isStrokeCommitted(100)).toBe(true);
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

  test('clampCentre keeps the ring inside the viewport', ({ expect }) => {
    expect(clampCentre({ x: 5, y: 500 }, 400, 300, 100)).toEqual({ x: 100, y: 200 });
    expect(clampCentre({ x: 200, y: 150 }, 400, 300, 100)).toEqual({ x: 200, y: 150 });
  });
});
