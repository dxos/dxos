//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { regionImage, regionImageMarkdown } from './region-image.ts';

describe('region image', () => {
  test('a region is a picture when one image is all it holds and its title says how it fits', ({ expect }) => {
    expect(regionImage('![A chart](https://example.com/a.png "cover")')).toEqual({
      src: 'https://example.com/a.png',
      alt: 'A chart',
      fit: 'cover',
    });
    expect(regionImage('\n![](a.png "contain")\n')).toEqual({ src: 'a.png', alt: '', fit: 'contain' });
    // An image with no fit, a title that is not one, or anything beside it is markdown like any other.
    expect(regionImage('![](a.png)')).toBeUndefined();
    expect(regionImage('![](a.png "A chart")')).toBeUndefined();
    expect(regionImage('Seen here:\n\n![](a.png "cover")')).toBeUndefined();
    expect(regionImage('')).toBeUndefined();
  });

  test('a picture is written as it is read, and a picture with no address is nothing', ({ expect }) => {
    const image = { src: 'https://example.com/a.png', alt: 'A chart', fit: 'cover' } as const;
    expect(regionImageMarkdown(image)).toBe('![A chart](https://example.com/a.png "cover")');
    expect(regionImage(regionImageMarkdown(image))).toEqual(image);
    expect(regionImageMarkdown({ ...image, src: '' })).toBe('');
    // What would end the image early is left out rather than written.
    expect(regionImage(regionImageMarkdown({ src: 'a b).png', alt: 'a]b', fit: 'contain' }))).toEqual({
      src: 'ab.png',
      alt: 'ab',
      fit: 'contain',
    });
  });
});
