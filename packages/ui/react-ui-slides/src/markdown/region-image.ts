//
// Copyright 2026 DXOS.org
//

import { IMAGE_FITS, type ImageFit } from './remark-slidev.ts';

/** A picture that is all a region holds: where it is, what it says, and how it fits the region's box. */
export type RegionImage = { src: string; alt: string; fit: ImageFit };

/** How a picture fits where a region has none yet: whole, so nothing of it is cut off. */
export const DEFAULT_IMAGE_FIT: ImageFit = 'contain';

export const isImageFit = (value: unknown): value is ImageFit => IMAGE_FITS.some((fit) => fit === value);

// One markdown image and nothing else, whose title is the fit: `![alt](src "cover")`.
const IMAGE = /^!\[([^\]]*)\]\(([^)\s]*)\s+"([^"]*)"\)$/;

/**
 * The picture a region gives its whole box to: its content is one image whose title says how it fits. An image with
 * no such title is markdown like any other, drawn at its own size.
 */
export const regionImage = (content: string): RegionImage | undefined => {
  const [, alt, src, fit] = IMAGE.exec(content.trim()) ?? [];
  return src !== undefined && isImageFit(fit) ? { src, alt, fit } : undefined;
};

/** The markdown of a region that gives its box to `image`; none while the picture has no address. */
export const regionImageMarkdown = ({ src, alt, fit }: RegionImage): string =>
  src.length > 0 ? `![${alt.replaceAll(/[[\]]/g, '')}](${src.replaceAll(/[\s)]/g, '')} "${fit}")` : '';
