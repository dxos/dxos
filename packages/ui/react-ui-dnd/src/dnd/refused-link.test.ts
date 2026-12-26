//
// Copyright 2026 DXOS.org
//

import { type DragLocation, type Input } from '@atlaskit/pragmatic-drag-and-drop/types';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { getRefusedLink } from './refused-link.ts';

describe('getRefusedLink', () => {
  const list = document.createElement('div');
  const item = list.appendChild(document.createElement('div'));
  const end: DragLocation = { input: makeInput(), dropTargets: [] };
  const { elementFromPoint } = document;
  afterEach(() => {
    document.elementFromPoint = elementFromPoint;
  });

  test('a link released over its last target lands there', () => {
    releaseOver(item);
    const last = over({ metaKey: true }, [list]);
    expect(getRefusedLink(end, last)).toEqual(last);
  });

  test.each<[string, Element | null]>([
    ['beside the last target', document.body],
    ['outside the window', null],
  ])('a link released %s is cancelled', (_, released) => {
    releaseOver(released);
    expect(getRefusedLink(end, over({ metaKey: true }, [list]))).toBeUndefined();
  });

  test('a link released beside its last tile, but in the same container, lands in the container', () => {
    releaseOver(list);
    const last = over({ metaKey: true }, [item, list]);
    expect(getRefusedLink(end, last)?.dropTargets.map(({ element }) => element)).toEqual([list]);
  });

  test('a move that ends over nothing is cancelled', () => {
    releaseOver(item);
    expect(getRefusedLink(end, over({}, [list]))).toBeUndefined();
  });

  test('a drop that the browser reported is left alone', () => {
    releaseOver(item);
    const dropped = over({ metaKey: true }, [list]);
    expect(getRefusedLink(dropped, dropped)).toBeUndefined();
  });
});

function makeInput(input: Partial<Input> = {}): Input {
  return {
    altKey: false,
    button: 0,
    buttons: 1,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    clientX: 10,
    clientY: 10,
    pageX: 10,
    pageY: 10,
    ...input,
  };
}

function over(input: Partial<Input>, elements: Element[]): DragLocation {
  return {
    input: makeInput(input),
    dropTargets: elements.map((element) => ({ element, data: {}, dropEffect: 'move', isActiveDueToStickiness: false })),
  };
}

function releaseOver(element: Element | null) {
  document.elementFromPoint = vi.fn(() => element);
}
