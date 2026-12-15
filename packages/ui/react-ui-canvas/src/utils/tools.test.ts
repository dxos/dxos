//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { defaultLinkRegistry, defaultNodeRegistry } from '../components/index.ts';
import { type Tool } from '../model/index.ts';
import { SHAPE_RECIPES } from './shape-recipe.ts';
import {
  CONTAINERS_GROUP,
  CONTENT_GROUP,
  DRAW_FOLD,
  DRAW_GROUP,
  EXTENSIONS_GROUP,
  LINK_FOLD,
  LINKS_GROUP,
  PATH_FOLD,
  SHAPE_FOLD,
  SHAPES_GROUP,
  type ToolGroup,
  TOOLS_GROUP,
  foldRuns,
  pressSelects,
  toolForKey,
  toolGroups,
} from './tools.ts';

const ALL = { create: true, link: true, update: true, delete: true };

const groupsOf = () => toolGroups(defaultNodeRegistry, defaultLinkRegistry, ALL);

const named = (groups: ToolGroup[], name: string) => groups.find((group) => group.name === name);

const kinds = (groups: ToolGroup[], name: string) =>
  named(groups, name)?.entries.flatMap((entry) => (entry.tool.kind === 'node' ? [entry.tool.node] : []));

const foldsOf = (group: ToolGroup | undefined) =>
  foldRuns(group?.entries ?? []).flatMap((run) =>
    'fold' in run
      ? [[run.fold.name, run.fold.entries.map((entry) => (entry.tool.kind === 'node' ? entry.tool.node : 'link'))]]
      : [],
  );

describe('toolGroups', () => {
  test('the create tools are split into shapes, links, lines and content, each a group of its own', () => {
    const groups = groupsOf();
    expect(groups.map((group) => group.name)).toEqual([
      TOOLS_GROUP,
      SHAPES_GROUP,
      LINKS_GROUP,
      DRAW_GROUP,
      CONTENT_GROUP,
      CONTAINERS_GROUP,
      EXTENSIONS_GROUP,
    ]);
    expect(kinds(groups, SHAPES_GROUP)).toEqual([
      'rect',
      'ellipse',
      'polygon',
      'cloud',
      ...SHAPE_RECIPES.map(({ id }) => id),
    ]);
    expect(kinds(groups, DRAW_GROUP)).toEqual(['polyline', 'spline', 'freehand', 'freehandShape']);
    expect(kinds(groups, CONTENT_GROUP)).toEqual(['note', 'icon']);
    expect(kinds(groups, CONTAINERS_GROUP)).toEqual(['hull', 'view']);
    expect(kinds(groups, EXTENSIONS_GROUP)).toEqual(['card']);
    // Every link path is in the links group, and nowhere else.
    expect(groups.filter((group) => group.entries.some((entry) => entry.tool.kind === 'link'))).toEqual([
      named(groups, LINKS_GROUP),
    ]);
  });

  test('the shapes flyout is a grid of icons; every other group lists as the rail does', () => {
    const groups = groupsOf();
    expect(named(groups, SHAPES_GROUP)?.layout).toBe('grid');
    expect(groups.filter((group) => group.layout !== undefined).map((group) => group.name)).toEqual([SHAPES_GROUP]);
  });

  test('laid flat, the recipes share one flyout, the link paths another, and the line tools two more', () => {
    const groups = groupsOf();
    expect(foldsOf(named(groups, SHAPES_GROUP))).toEqual([[SHAPE_FOLD, SHAPE_RECIPES.map(({ id }) => id)]]);
    expect(foldsOf(named(groups, DRAW_GROUP))).toEqual([
      [PATH_FOLD, ['polyline', 'spline']],
      [DRAW_FOLD, ['freehand', 'freehandShape']],
    ]);
    const [links] = foldsOf(named(groups, LINKS_GROUP));
    expect(links).toEqual([LINK_FOLD, Object.values(defaultLinkRegistry).map(() => 'link')]);
    // The fold leads with the default variant.
    expect(named(groups, LINKS_GROUP)?.entries[0].tool).toEqual({ kind: 'link', path: 'ortho' });
  });

  test('the two splines are told apart: the link path and the drawn line', () => {
    const labels = groupsOf().flatMap((group) => group.entries.map((entry) => entry.label));
    expect(new Set(labels).size).toBe(labels.length);
  });

  test('a kind that names a built-in group joins it, once, in its layout', () => {
    const { rect, card } = defaultNodeRegistry;
    const groups = toolGroups({ rect, card: { ...card, group: SHAPES_GROUP } }, defaultLinkRegistry, ALL);
    expect(groups.filter((group) => group.name === SHAPES_GROUP)).toHaveLength(1);
    expect(kinds(groups, SHAPES_GROUP)).toEqual(['rect', 'card']);
    expect(named(groups, SHAPES_GROUP)?.layout).toBe('grid');
  });

  test('a group with no tools is left out', () => {
    const { rect, ellipse } = defaultNodeRegistry;
    const groups = toolGroups({ rect, ellipse }, defaultLinkRegistry, ALL);
    expect(groups.map((group) => group.name)).toEqual([TOOLS_GROUP, SHAPES_GROUP, LINKS_GROUP]);
    expect(toolGroups({ rect, ellipse }, defaultLinkRegistry, { ...ALL, link: false }).map(({ name }) => name)).toEqual(
      [TOOLS_GROUP, SHAPES_GROUP],
    );
  });

  test('a press on an element selects it only with Select; a create tool draws over it and the hand moves the view', () => {
    expect(pressSelects({ kind: 'select' })).toBe(true);
    expect(pressSelects({ kind: 'node', node: 'rect' })).toBe(false);
    expect(pressSelects({ kind: 'hand' })).toBe(false);
  });
});

describe('toolForKey', () => {
  test('a key picks its tool, unless the host leaves that tool out', () => {
    expect(toolForKey(defaultNodeRegistry, defaultLinkRegistry, ALL, 'r')).toEqual({ kind: 'node', node: 'rect' });
    const noRect = (tool: Tool) => !(tool.kind === 'node' && tool.node === 'rect');
    expect(toolForKey(defaultNodeRegistry, defaultLinkRegistry, ALL, 'r', noRect)).toBeUndefined();
    expect(toolForKey(defaultNodeRegistry, defaultLinkRegistry, ALL, 'r', () => true)).toEqual({
      kind: 'node',
      node: 'rect',
    });
  });
});
