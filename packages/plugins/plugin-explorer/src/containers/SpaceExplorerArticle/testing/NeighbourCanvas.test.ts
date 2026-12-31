//
// Copyright 2026 DXOS.org
//

// @vitest-environment happy-dom

import { describe, test } from 'vitest';

import { MAX_CARDS, capCards, cardsOf, placeCards } from './NeighbourCanvas.tsx';
import { type Neighbour } from './view.ts';

const neighbour = (direction: Neighbour['direction'], id: string, via = 'owner'): Neighbour => ({
  direction,
  via,
  relation: false,
  id,
  typename: 'com.example.type.thing',
  title: id,
});

const many = (direction: Neighbour['direction'], count: number) =>
  Array.from({ length: count }, (_, index) => neighbour(direction, `${direction}-${index}`));

describe('NeighbourCanvas layout', () => {
  test('draws a neighbour joined by two refs once', ({ expect }) => {
    const cards = cardsOf([neighbour('out', 'a', 'owner'), neighbour('out', 'a', 'lead'), neighbour('in', 'a')]);
    expect(cards.map(({ key, caption }) => [key, caption])).toEqual([
      ['out:a', 'owner, lead'],
      ['in:a', 'owner'],
    ]);
  });

  test('caps the cards and keeps those of the smaller side', ({ expect }) => {
    const cards = capCards(cardsOf([...many('in', 18), ...many('out', 3)]));
    expect(cards).toHaveLength(MAX_CARDS);
    expect(cards.filter(({ direction }) => direction === 'out')).toHaveLength(3);
    expect(capCards(cardsOf([...many('in', 2), ...many('out', 18)]))).toHaveLength(MAX_CARDS);
  });

  test('caps the cards with one of each type in turn', ({ expect }) => {
    const message = { ...neighbour('in', 'last'), typename: 'com.example.type.message' };
    const cards = capCards(cardsOf([...many('in', 40), message]));
    expect(cards).toHaveLength(MAX_CARDS);
    expect(cards[1].id).toBe('last');
  });

  test('puts incoming on the left and outgoing on the right, with no arrow at the height of a nearer card', ({
    expect,
  }) => {
    const placed = placeCards(cardsOf([...many('in', 12), ...many('out', 2)]));
    expect(placed.every(({ direction, center }) => (direction === 'in' ? center.x < 0 : center.x > 0))).toBe(true);
    const incoming = placed.filter(({ direction }) => direction === 'in');
    const near = Math.max(...incoming.map(({ center }) => center.x));
    const rows = new Set(incoming.filter(({ center }) => center.x === near).map(({ center }) => center.y));
    const outer = incoming.filter(({ center }) => center.x !== near);
    expect(outer).toHaveLength(6);
    expect(outer.some(({ center }) => rows.has(center.y))).toBe(false);
  });
});
