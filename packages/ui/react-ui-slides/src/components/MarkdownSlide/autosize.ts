//
// Copyright 2026 DXOS.org
//

import { type RefObject, useLayoutEffect, useRef } from 'react';

/** The scale a slide's body is drawn at, which the slide's own classes read. */
export const AUTOSIZE_VARIABLE = '--slide-autosize';

/** The smallest scale a body is shrunk to; under it the text stops being readable from the room. */
export const AUTOSIZE_MIN = 0.5;

// Seven halvings of the range settle the scale to under half a percent.
const STEPS = 7;

// A box's two heights are each rounded to a pixel, so content that fits can read one pixel over.
const TOLERANCE = 1;

/** True when a region of the slide holds more than its cell; a slide embedded in this one answers for its own. */
const overflows = (slide: HTMLElement): boolean =>
  Array.from(slide.querySelectorAll<HTMLElement>('[data-region]')).some(
    (cell) =>
      cell.closest('[data-slide]') === slide &&
      (cell.scrollHeight > cell.clientHeight + TOLERANCE || cell.scrollWidth > cell.clientWidth + TOLERANCE),
  );

/**
 * Sets the slide's body to the largest scale, up to its own size, at which every region fits its cell, and returns
 * that scale. A body that fits at no scale down to {@link AUTOSIZE_MIN} is left at the minimum.
 */
export const fitSlide = (slide: HTMLElement): number => {
  slide.style.removeProperty(AUTOSIZE_VARIABLE);
  if (!overflows(slide)) {
    return 1;
  }

  let fits = AUTOSIZE_MIN;
  let over = 1;
  for (let step = 0; step < STEPS; step++) {
    const scale = (fits + over) / 2;
    slide.style.setProperty(AUTOSIZE_VARIABLE, String(scale));
    if (overflows(slide)) {
      over = scale;
    } else {
      fits = scale;
    }
  }

  slide.style.setProperty(AUTOSIZE_VARIABLE, String(fits));
  return fits;
};

/**
 * Keeps a slide's body fitted to its cells while `enabled`: when what it draws (`drawn`) or the theme it is drawn in
 * (`style`) changes, when the slide gets its size, and when a font or a picture it was measured without arrives.
 */
export const useAutosize = (enabled: boolean, drawn: unknown, style: unknown): RefObject<HTMLDivElement | null> => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slide = ref.current;
    if (!slide || !enabled) {
      return;
    }

    let disposed = false;
    const fit = () => {
      if (!disposed) {
        fitSlide(slide);
      }
    };

    // Fitting before paint keeps a redraw from showing a frame at full size, since the cleanup clears the scale.
    fit();
    // The observer reports again when a slide drawn hidden is given its size.
    const observer = new ResizeObserver(fit);
    observer.observe(slide);
    // A font a theme names after the page's first fonts are in is reported here, and by no promise already kept.
    const { fonts } = slide.ownerDocument;
    fonts.addEventListener('loadingdone', fit);
    slide.addEventListener('load', fit, true);
    return () => {
      disposed = true;
      observer.disconnect();
      fonts.removeEventListener('loadingdone', fit);
      slide.removeEventListener('load', fit, true);
      slide.style.removeProperty(AUTOSIZE_VARIABLE);
    };
  }, [enabled, drawn, style]);

  return ref;
};
