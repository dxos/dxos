//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { EDGE_PAN_SPEED, EDGE_PAN_ZONE, edgeVelocity } from './useEdgePan.ts';

const rect = { left: 100, top: 50, width: 800, height: 600 };

describe('edgeVelocity', () => {
  test('the middle of the canvas does not pan', ({ expect }) => {
    expect(edgeVelocity(rect, { x: 500, y: 350 })).toEqual({ x: 0, y: 0 });
    expect(edgeVelocity(rect, { x: 100 + EDGE_PAN_ZONE, y: 350 })).toEqual({ x: 0, y: 0 });
  });

  test('the pan grows with the depth into the zone, to full speed at the edge and past it', ({ expect }) => {
    const half = edgeVelocity(rect, { x: 100 + EDGE_PAN_ZONE / 2, y: 350 }).x;
    expect(half).toBeCloseTo(-EDGE_PAN_SPEED / 4);
    expect(edgeVelocity(rect, { x: 100, y: 350 }).x).toBe(-EDGE_PAN_SPEED);
    expect(edgeVelocity(rect, { x: 60, y: 350 }).x).toBe(-EDGE_PAN_SPEED);
    expect(edgeVelocity(rect, { x: 900, y: 650 })).toEqual({ x: EDGE_PAN_SPEED, y: EDGE_PAN_SPEED });
  });

  test('a small canvas keeps a middle that does not pan', ({ expect }) => {
    expect(edgeVelocity({ left: 0, top: 0, width: 100, height: 100 }, { x: 50, y: 30 })).toEqual({ x: 0, y: 0 });
  });
});
