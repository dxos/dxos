//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import {
  clickCreates,
  clickSelects,
  doubleClickTarget,
  dragSelects,
  editableTool,
  extrudesFace,
  faceName,
  groundSnap,
  menuSelection,
  orbitButtons,
  restingCenter,
  sameFace,
} from './tools.ts';

describe('tools', () => {
  test('the orbit tool gives the left button to the orbit; every other tool keeps it', () => {
    expect(orbitButtons('orbit')).toBe('all');
    expect(orbitButtons('select')).toBe('secondary');
    expect(orbitButtons('move')).toBe('secondary');
    expect(orbitButtons({ create: 'cube' })).toBe('secondary');
  });

  test('a click with the orbit tool selects nothing', () => {
    expect(clickSelects('orbit')).toBe(false);
    expect(clickSelects('select')).toBe(true);
  });

  test('a drag over empty space sweeps a marquee with Select alone', () => {
    expect(dragSelects('select')).toBe(true);
    for (const tool of ['orbit', 'move', 'rotate', 'scale', 'link', 'line', 'extrude'] as const) {
      expect(dragSelects(tool)).toBe(false);
    }
    expect(dragSelects({ create: 'cube' })).toBe(false);
    expect(dragSelects({ place: 'crate' })).toBe(false);
  });

  test('a new shape rests on the ground: its unit body sits above the point clicked, not through it', () => {
    expect(restingCenter({ x: 2, y: 0, z: -1 })).toEqual({ x: 2, y: 0.5, z: -1 });
  });

  test('locked, only select and orbit stay: every editing tool falls back to select', () => {
    expect(editableTool('orbit', true)).toBe('orbit');
    expect(editableTool('select', true)).toBe('select');
    for (const tool of ['move', 'rotate', 'scale', 'link', 'extrude'] as const) {
      expect(editableTool(tool, true)).toBe('select');
    }
    expect(editableTool({ create: 'cube' }, true)).toBe('select');
    expect(editableTool('move', false)).toBe('move');
  });

  test('a placed point snaps to the nearest grid point on the ground, and stays put with snapping off', () => {
    expect(groundSnap({ x: 1.4, y: 0, z: -2.6 }, 1)).toEqual({ x: 1, y: 0, z: -3 });
    expect(groundSnap({ x: 1.4, y: 0, z: -2.6 }, 0)).toEqual({ x: 1.4, y: 0, z: -2.6 });
  });

  test('a create or place tool creates only on empty space; on an element the click selects, as Select does', () => {
    expect(clickCreates({ create: 'cube' }, undefined)).toBe(true);
    expect(clickCreates({ create: 'cube' }, 'box')).toBe(false);
    expect(clickCreates({ place: 'hub' }, 'box')).toBe(false);
    expect(clickCreates('select', undefined)).toBe(false);
  });

  test('a right-click on an unselected element selects it first; on the selection or empty space it keeps it', () => {
    expect(menuSelection(['a'], 'b')).toEqual(['b']);
    expect(menuSelection(['a', 'b'], 'b')).toEqual(['a', 'b']);
    expect(menuSelection(['a'], undefined)).toEqual(['a']);
  });

  test('a double-click drills into a composite, selects the picked face of a plain element, and else does nothing', () => {
    expect(doubleClickTarget('team', 'team-parts', { x: 0.2, y: 0.9, z: 0 })).toEqual({ drill: 'team-parts' });
    expect(doubleClickTarget('box', undefined, { x: 0.2, y: 0.9, z: 0.1 })).toEqual({
      face: { element: 'box', normal: { x: 0, y: 1, z: 0 } },
    });
    expect(doubleClickTarget('box', undefined, undefined)).toBeUndefined();
    expect(doubleClickTarget(undefined, undefined, { x: 0, y: 1, z: 0 })).toBeUndefined();
  });

  test('while a composite is being edited, a double-click off its parts leaves it', () => {
    expect(doubleClickTarget(undefined, undefined, undefined, true)).toEqual({ leave: true });
    // On one of its parts the double-click still does what it does anywhere.
    expect(doubleClickTarget('box', undefined, { x: 0, y: 1, z: 0 }, true)).toEqual({
      face: { element: 'box', normal: { x: 0, y: 1, z: 0 } },
    });
  });

  test('the extrude tool offers the face under the pointer: the selected face once there is one, else any face', () => {
    const top = { element: 'box', normal: { x: 0, y: 1, z: 0 } };
    expect(extrudesFace('extrude', top, undefined)).toBe(true);
    expect(extrudesFace('extrude', undefined, undefined)).toBe(false);
    expect(extrudesFace('select', top, undefined)).toBe(false);
    expect(extrudesFace('line', top, undefined)).toBe(false);
    expect(extrudesFace('extrude', top, { ...top })).toBe(true);
    expect(extrudesFace('extrude', { element: 'box', normal: { x: 1, y: 0, z: 0 } }, top)).toBe(false);
    expect(extrudesFace('extrude', { ...top, element: 'other' }, top)).toBe(false);
  });

  test('a part of a side that a line cut off is a face of its own: not the whole side, nor the other part', () => {
    const top = { element: 'box', normal: { x: 0, y: 1, z: 0 } };
    const at = (x: number, z: number) => ({ x, y: 0.5, z });
    const corner = { ...top, region: [at(0.5, 0), at(0.5, 0.5), at(0, 0.5)] };
    const rest = { ...top, region: [at(0, 0.5), at(-0.5, 0.5), at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0)] };
    expect(sameFace(corner, { ...top, region: [at(0, 0.5), at(0.5, 0), at(0.5, 0.5)] })).toBe(true);
    expect(sameFace(corner, top)).toBe(false);
    expect(sameFace(corner, rest)).toBe(false);
    // With the corner selected, Extrude offers the corner and neither the rest of the side nor the side as a whole.
    expect(extrudesFace('extrude', corner, corner)).toBe(true);
    expect(extrudesFace('extrude', rest, corner)).toBe(false);
    expect(extrudesFace('extrude', top, corner)).toBe(false);
  });

  test('two faces are the same only on one element along one axis; none matches only none', () => {
    const top = { element: 'box', normal: { x: 0, y: 1, z: 0 } };
    expect(sameFace(top, { element: 'box', normal: { x: 0, y: 1, z: 0 } })).toBe(true);
    expect(sameFace(top, { element: 'box', normal: { x: 0, y: -1, z: 0 } })).toBe(false);
    expect(sameFace(top, { element: 'lid', normal: { x: 0, y: 1, z: 0 } })).toBe(false);
    expect(sameFace(top, undefined)).toBe(false);
    expect(sameFace(undefined, undefined)).toBe(true);
  });

  test('a face is named by the axis it points out along', () => {
    expect(faceName({ x: 0, y: 1, z: 0 })).toBe('+Y');
    expect(faceName({ x: -1, y: 0, z: 0 })).toBe('−X');
    expect(faceName({ x: 0, y: 0, z: 1 })).toBe('+Z');
    // A pick's rounding leaves a side a hair off its axis.
    expect(faceName({ x: 0.01, y: 0.999, z: 0 })).toBe('+Y');
  });

  test('a face no axis is normal to, as a chamfer is, is named by the axes it leans along', () => {
    expect(faceName({ x: 1, y: 0, z: 1 })).toBe('+X+Z');
    expect(faceName({ x: -0.5, y: 0.5, z: 0.707 })).toBe('−X+Y+Z');
  });
});
