//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';

import { type SurfaceElement, type SurfaceListInput, isVisible, listVisibleSurfaces } from './surfaces.ts';

const WINDOW = { width: 1000, height: 800 };

const layout: AppCapabilities.Layout = {
  mode: 'multi',
  dialogOpen: false,
  sidebarOpen: true,
  complementarySidebarOpen: false,
  workspace: 'root/space',
  active: ['root/space/doc-1', 'root/space/doc-2', 'root/space/closed'],
  inactive: [],
  scrollIntoView: undefined,
};

const elements: SurfaceElement[] = [
  { kind: 'plank', id: 'root/space/doc-1', bounds: { x: 0, y: 0, width: 500, height: 800 } },
  // Scrolled off to the right of the window.
  { kind: 'plank', id: 'root/space/doc-2', bounds: { x: 1200, y: 0, width: 500, height: 800 } },
  { kind: 'attendable', id: 'root/space/doc-1~comments', bounds: { x: 500, y: 0, width: 300, height: 800 } },
  {
    kind: 'surface',
    id: 'doc-1',
    role: 'org.dxos.role.article',
    component: 'MarkdownArticle',
    bounds: { x: 0, y: 40, width: 500, height: 760 },
  },
  { kind: 'surface', id: 'doc-1', role: 'org.dxos.role.article', bounds: { x: 0, y: 40, width: 10, height: 10 } },
  { kind: 'surface', id: 'doc-1', role: 'org.dxos.role.toolbar', bounds: { x: 0, y: 0, width: 500, height: 40 } },
  // Mounted but draws nothing.
  { kind: 'surface', id: 'hidden', role: 'org.dxos.role.section' },
];

const input = (overrides: Partial<SurfaceListInput> = {}): SurfaceListInput => ({
  layout,
  attention: ['root/space/doc-1'],
  window: WINDOW,
  elements,
  describe: (id) => (id === 'root/space/doc-1' ? { type: 'org.dxos.type.document', label: 'Doc 1' } : undefined),
  ...overrides,
});

describe('listVisibleSurfaces', () => {
  test('lists visible planks first, then regions, then surfaces by size', ({ expect }) => {
    const result = listVisibleSurfaces(input());
    expect(result.surfaces.map(({ kind, id, role }) => [kind, id, role])).toEqual([
      ['plank', 'root/space/doc-1', undefined],
      ['attendable', 'root/space/doc-1~comments', undefined],
      ['surface', 'doc-1', 'org.dxos.role.article'],
      ['surface', 'doc-1', 'org.dxos.role.toolbar'],
    ]);
    expect(result.truncated).toBe(0);
    expect(result.layout).toMatchObject({ mode: 'multi', active: layout.active });
    expect(result.window).toEqual(WINDOW);
  });

  test('joins graph descriptions and attention', ({ expect }) => {
    const [plank, , article] = listVisibleSurfaces(input()).surfaces;
    expect(plank).toMatchObject({ label: 'Doc 1', type: 'org.dxos.type.document', attended: true, mounted: true });
    // A bare object id matches the qualified path attention holds.
    expect(article).toMatchObject({ attended: true, component: 'MarkdownArticle' });
    // The larger of two elements for one surface wins.
    expect(article.bounds).toEqual({ x: 0, y: 40, width: 500, height: 760 });
  });

  test('includes off-screen and unmounted planks on request', ({ expect }) => {
    const result = listVisibleSurfaces(input({ includeHidden: true }));
    const byId = new Map(result.surfaces.map((surface) => [`${surface.id}:${surface.role ?? ''}`, surface]));
    expect(byId.get('root/space/doc-2:')).toMatchObject({ mounted: true, visible: false });
    expect(byId.get('root/space/closed:')).toMatchObject({ mounted: false, visible: false, attended: false });
    expect(byId.get('hidden:org.dxos.role.section')).toMatchObject({ mounted: true, visible: false });
  });

  test('truncates to the limit and reports how many were left out', ({ expect }) => {
    const result = listVisibleSurfaces(input({ limit: 2 }));
    expect(result.surfaces).toHaveLength(2);
    expect(result.truncated).toBe(2);
  });

  test('degrades without a layout', ({ expect }) => {
    const result = listVisibleSurfaces(input({ layout: undefined, attention: [] }));
    expect(result.layout).toBeUndefined();
    expect(result.surfaces[0]).toMatchObject({ kind: 'plank', id: 'root/space/doc-1', attended: false });
  });
});

describe('isVisible', () => {
  test('requires a drawn box that intersects the window', ({ expect }) => {
    expect(isVisible(undefined, WINDOW)).toBe(false);
    expect(isVisible({ x: 0, y: 0, width: 0, height: 10 }, WINDOW)).toBe(false);
    expect(isVisible({ x: -100, y: 0, width: 50, height: 10 }, WINDOW)).toBe(false);
    expect(isVisible({ x: -100, y: 0, width: 150, height: 10 }, WINDOW)).toBe(true);
    expect(isVisible({ x: 999, y: 799, width: 10, height: 10 }, WINDOW)).toBe(true);
  });
});
