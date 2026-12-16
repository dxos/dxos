//
// Copyright 2026 DXOS.org
//

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';

import type * as ViewportService from '../types/ViewportService.ts';

export const DEFAULT_SURFACE_LIMIT = 40;
export const MAX_SURFACE_LIMIT = 200;

/** A surface element as read off the document: what it is, and where it is drawn. */
export type SurfaceElement = {
  readonly kind: ViewportService.SurfaceKind;
  readonly id: string;
  readonly role?: string;
  readonly component?: string;
  /** Absent when the element draws nothing. */
  readonly bounds?: ViewportService.Bounds;
};

/** What the app graph knows about a node id. */
export type NodeDescription = Pick<ViewportService.Surface, 'type' | 'label' | 'subject'>;

export type SurfaceListInput = {
  readonly layout?: AppCapabilities.Layout;
  readonly attention: readonly string[];
  readonly window: { readonly width: number; readonly height: number };
  readonly elements: readonly SurfaceElement[];
  readonly describe: (id: string) => NodeDescription | undefined;
  readonly limit?: number;
  readonly includeHidden?: boolean;
};

const area = (bounds?: ViewportService.Bounds) => (bounds ? bounds.width * bounds.height : 0);

export const isVisible = (bounds: ViewportService.Bounds | undefined, window: SurfaceListInput['window']): boolean =>
  bounds !== undefined &&
  bounds.width > 0 &&
  bounds.height > 0 &&
  bounds.x < window.width &&
  bounds.y < window.height &&
  bounds.x + bounds.width > 0 &&
  bounds.y + bounds.height > 0;

/** Keeps the largest element per key: a node rendered twice (e.g. heading and body) is one surface. */
const largestBy = (elements: readonly SurfaceElement[], key: (element: SurfaceElement) => string) => {
  const byKey = new Map<string, SurfaceElement>();
  for (const element of elements) {
    const existing = byKey.get(key(element));
    if (!existing || area(element.bounds) > area(existing.bounds)) {
      byKey.set(key(element), element);
    }
  }
  return byKey;
};

/**
 * Joins the layout, attention and the document's surface elements into the list of what is on screen:
 * open planks first (in layout order), then other attention regions, then mounted surfaces by size.
 */
export const listVisibleSurfaces = (input: SurfaceListInput): ViewportService.VisibleSurfaces => {
  const limit = Math.min(MAX_SURFACE_LIMIT, Math.max(1, Math.floor(input.limit ?? DEFAULT_SURFACE_LIMIT)));
  const attended = new Set(input.attention);
  // Surface ids are often bare object ids while attention holds qualified graph paths.
  const isAttended = (id: string) => attended.has(id) || input.attention.some((path) => path.endsWith(`/${id}`));

  const regions = largestBy(
    input.elements.filter((element) => element.kind !== 'surface'),
    (element) => element.id,
  );
  const surfaces = largestBy(
    input.elements.filter((element) => element.kind === 'surface'),
    (element) => `${element.id}\u0000${element.role ?? ''}`,
  );

  const toSurface = (
    id: string,
    kind: ViewportService.SurfaceKind,
    element: SurfaceElement | undefined,
  ): ViewportService.Surface => ({
    id,
    kind,
    role: element?.role,
    component: element?.component,
    ...input.describe(id),
    attended: isAttended(id),
    mounted: element !== undefined,
    visible: isVisible(element?.bounds, input.window),
    bounds: element?.bounds,
  });

  const active = input.layout?.active ?? [];
  const planks = active.map((id) => toSurface(id, 'plank', regions.get(id)));
  const others = [...regions.values()]
    .filter((element) => !active.includes(element.id))
    .map((element) => toSurface(element.id, element.kind, element));
  const mounted = [...surfaces.values()]
    .sort((a, b) => area(b.bounds) - area(a.bounds))
    .map((element) => toSurface(element.id, 'surface', element));

  const all = [...planks, ...others, ...mounted].filter((surface) => input.includeHidden || surface.visible);
  const layout = input.layout;
  return {
    layout: layout && {
      mode: layout.mode,
      workspace: layout.workspace,
      active: layout.active,
      inactive: layout.inactive,
      dialogOpen: layout.dialogOpen,
      sidebarOpen: layout.sidebarOpen,
      complementarySidebarOpen: layout.complementarySidebarOpen,
    },
    attention: [...input.attention],
    window: { width: input.window.width, height: input.window.height },
    surfaces: all.slice(0, limit),
    truncated: Math.max(0, all.length - limit),
  };
};
