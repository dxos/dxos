//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as ViewportService from '../types/ViewportService.ts';
import { type SurfaceElement } from './surfaces.ts';

/** Every attention region (deck planks, companions) carries its qualified id here, in every build. */
const ATTENDABLE_ATTRIBUTE = 'data-attendable-id';
const PLANK_TEST_ID = 'deck.plank';
/** Dev builds wrap every mounted React surface in this element (`display: contents`). */
const SURFACE_TAG = 'dx-surface';
/** The surface-debug overlay draws over everything; it is never part of what the user is looking at. */
const OVERLAY_ID = 'dx-surface-overlay';

export const DEFAULT_MAX_WIDTH = 1280;
export const MAX_WIDTH = 2048;
export const MIN_WIDTH = 200;
export const DEFAULT_MAX_HEIGHT = 2048;

/** A mounted `<dx-surface>` as dev builds expose it, for the debug snapshot's flat surface list. */
export type MountedSurface = { id?: string; role?: string; component?: string };

const toBounds = (rect: DOMRect): ViewportService.Bounds => ({
  x: Math.round(rect.x),
  y: Math.round(rect.y),
  width: Math.round(rect.width),
  height: Math.round(rect.height),
});

/** A `display: contents` element has no box of its own, so it draws where its children draw. */
const elementBounds = (element: Element): ViewportService.Bounds | undefined => {
  const rect = element.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    return toBounds(rect);
  }
  const children = Array.from(element.children)
    .map(elementBounds)
    .filter((bounds): bounds is ViewportService.Bounds => bounds !== undefined);
  if (children.length === 0) {
    return undefined;
  }
  const left = Math.min(...children.map((bounds) => bounds.x));
  const top = Math.min(...children.map((bounds) => bounds.y));
  const right = Math.max(...children.map((bounds) => bounds.x + bounds.width));
  const bottom = Math.max(...children.map((bounds) => bounds.y + bounds.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
};

/** The mounted `<dx-surface>` wrappers; empty outside dev builds. */
export const listMountedSurfaces = (doc: Document | undefined = globalThis.document): MountedSurface[] =>
  doc
    ? Array.from(doc.querySelectorAll(SURFACE_TAG)).map((element) => ({
        id: element.getAttribute('data-id') ?? undefined,
        role: element.getAttribute('data-role') ?? undefined,
        component: element.getAttribute('data-component') ?? undefined,
      }))
    : [];

/** Reads every addressable surface element in the document. */
export const readSurfaceElements = (doc: Document): SurfaceElement[] => {
  const regions = Array.from(doc.querySelectorAll(`[${ATTENDABLE_ATTRIBUTE}]`)).flatMap((element) => {
    const id = element.getAttribute(ATTENDABLE_ATTRIBUTE);
    return id
      ? [
          {
            kind: element.getAttribute('data-testid') === PLANK_TEST_ID ? ('plank' as const) : ('attendable' as const),
            id,
            bounds: elementBounds(element),
          },
        ]
      : [];
  });
  const surfaces = Array.from(doc.querySelectorAll(SURFACE_TAG)).flatMap((element) => {
    // An anonymous surface has no id to address it by.
    const id = element.getAttribute('data-id');
    return id
      ? [
          {
            kind: 'surface' as const,
            id,
            role: element.getAttribute('data-role') ?? undefined,
            component: element.getAttribute('data-component') ?? undefined,
            bounds: elementBounds(element),
          },
        ]
      : [];
  });
  return [...regions, ...surfaces];
};

const largestChild = (element: Element): HTMLElement | undefined => {
  let best: { element: HTMLElement; area: number } | undefined;
  for (const child of Array.from(element.children)) {
    if (!(child instanceof HTMLElement)) {
      continue;
    }
    const bounds = elementBounds(child);
    const area = bounds ? bounds.width * bounds.height : 0;
    if (area > 0 && (!best || area > best.area)) {
      best = { element: child, area };
    }
  }
  return best?.element;
};

/** Finds the element to capture for a surface id: an attention region first, then a `<dx-surface>`. */
export const findSurfaceElement = (doc: Document, id: string, role?: string): HTMLElement | undefined => {
  const escaped = CSS.escape(id);
  const regions = Array.from(doc.querySelectorAll<HTMLElement>(`[${ATTENDABLE_ATTRIBUTE}="${escaped}"]`));
  const region =
    regions.find((element) => element.getAttribute('data-testid') === PLANK_TEST_ID) ??
    regions.find((element) => elementBounds(element) !== undefined);
  if (region && !role) {
    return region;
  }

  const selector = role
    ? `${SURFACE_TAG}[data-id="${escaped}"][data-role="${CSS.escape(role)}"]`
    : `${SURFACE_TAG}[data-id="${escaped}"]`;
  for (const surface of Array.from(doc.querySelectorAll<HTMLElement>(selector))) {
    const rect = surface.getBoundingClientRect();
    // The wrapper is `display: contents`, so the image is taken of what it renders.
    const target = rect.width > 0 && rect.height > 0 ? surface : largestChild(surface);
    if (target) {
      return target;
    }
  }
  return region;
};

/** Captures an element as a PNG, scaled down to fit the bounds the model can usefully read. */
export const captureElement = (
  element: HTMLElement,
  options: { maxWidth?: number; maxHeight?: number } = {},
): Effect.Effect<{ data: string; width: number; height: number }, ViewportService.CaptureError> =>
  Effect.gen(function* () {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return yield* Effect.fail(new ViewportService.CaptureError({ message: 'The surface is not drawn.' }));
    }
    const maxWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, options.maxWidth ?? DEFAULT_MAX_WIDTH));
    const maxHeight = options.maxHeight ?? DEFAULT_MAX_HEIGHT;
    const pixelRatio = Math.min(globalThis.devicePixelRatio || 1, maxWidth / rect.width, maxHeight / rect.height);
    const doc = element.ownerDocument;
    const backgroundColor = doc.defaultView?.getComputedStyle(doc.body).backgroundColor;

    const dataUrl = yield* Effect.tryPromise({
      // Loaded on demand: the library is only needed when the agent asks to look.
      try: () =>
        import('html-to-image').then(({ toPng }) =>
          toPng(element, {
            pixelRatio,
            backgroundColor,
            filter: (node) => node.id !== OVERLAY_ID,
          }),
        ),
      catch: (cause) => new ViewportService.CaptureError({ cause }),
    });

    const comma = dataUrl.indexOf(',');
    return {
      data: dataUrl.slice(comma + 1),
      width: Math.round(rect.width * pixelRatio),
      height: Math.round(rect.height * pixelRatio),
    };
  });
