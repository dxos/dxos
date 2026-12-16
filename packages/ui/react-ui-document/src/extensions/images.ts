//
// Copyright 2026 DXOS.org
//

import { Mark, parse } from 'wordgard/doc';
import { GardState } from 'wordgard/state';
import { CaptionedFigure, Figure, Image, ImageSize } from 'wordgard/types';

/** The pixel width `ImageSize` writes (`width: 320px`). */
const readWidth = (value: string): number | typeof parse.Reject => {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return match ? Math.round(Number(match[1])) : parse.Reject;
};

/**
 * Reads an image's `style="width: …px"` back as its `ImageSize`: Wordgard writes the size into the HTML but its own
 * mark has no rule to read it, so a width is lost whenever a document is loaded from HTML. A schema type's rules may
 * produce another mark, so this type is never applied to anything; it only carries the rule.
 */
const ImageSizeParser: Mark.Type<number> = Mark.Type.define<number>('ImageSizeParser', {
  validate: 'number',
  target: [Image, Figure, CaptionedFigure],
  shape: { attribute: 'data-wg-image-size', value: (size: number) => String(size) },
  parseRules: [{ attribute: 'style/width', readAttribute: readWidth, mark: ImageSize }],
});

/** Image widths read from HTML, as Wordgard writes them. */
export const imageSizes = (): GardState.Extension => GardState.schemaElement.of([ImageSizeParser]);
