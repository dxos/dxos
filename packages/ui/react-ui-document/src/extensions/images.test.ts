//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { GardState } from 'wordgard/state';
import { ImageSize } from 'wordgard/types';

import { createBasicExtensions } from './basic.ts';

const sizes = (html: string): (number | undefined)[] => {
  const { doc } = GardState.create({ doc: html, config: createBasicExtensions() });
  const found: (number | undefined)[] = [];
  doc.iterate(0, doc.length, (node) => {
    if (node.name === 'Image' || node.name === 'Figure') {
      found.push(node.mark(ImageSize));
    }
  });
  return found;
};

describe('imageSizes', () => {
  test('an image keeps the width it was written with', ({ expect }) => {
    expect(
      sizes(
        '<p>An <img src="a.svg" style="width: 48px"> icon.</p><figure><img src="b.svg" style="width: 320px"></figure>',
      ),
    ).toEqual([48, 320]);
  });

  test('an image without a pixel width has no size', ({ expect }) => {
    expect(sizes('<p><img src="a.svg"> and <img src="b.svg" style="width: 50%"></p>')).toEqual([undefined, undefined]);
  });

  test('a width on anything else is ignored', ({ expect }) => {
    const { doc } = GardState.create({
      doc: '<p style="width: 200px">Text</p>',
      config: createBasicExtensions(),
    });
    expect(doc.textContent()).toBe('Text');
  });
});
