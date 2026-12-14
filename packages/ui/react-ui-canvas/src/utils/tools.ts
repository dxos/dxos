//
// Copyright 2026 DXOS.org
//

import { type Capabilities, type LinkRegistry, type NodeRegistry, type Tool } from '../model/index.ts';

/**
 * A tool the rail offers, with its icon, label and key; `T` is the host's own tool value (the 2D canvas's `Tool`).
 * Adjacent entries of a group that name the same `fold` share one flyout button.
 */
export type ToolEntry<T = Tool> = { tool: T; icon: string; label: string; key?: string; fold?: string };

/** The select tool's icon, which every scene view's rail uses. */
export const SELECT_ICON = 'ph--cursor--regular';

/** The hand: 2D pans with it, 3D orbits with it, so a rail reads the same in either. */
export const HAND_ICON = 'ph--hand--regular';

const BASE: ToolEntry[] = [
  { tool: { kind: 'select' }, icon: SELECT_ICON, label: 'Select', key: 'V' },
  { tool: { kind: 'hand' }, icon: HAND_ICON, label: 'Pan', key: 'H' },
];

/** The group of the fixed tools, which the rail ends with the read-only toggle. */
export const TOOLS_GROUP = 'Tools';

/** The group of the tools that make elements, where a rail does not split them further. */
export const CREATE_GROUP = 'Create';

/** The group of the closed shapes: the plain ones, then the recipes. */
export const SHAPES_GROUP = 'Shapes';

/** The group of the link types. */
export const LINKS_GROUP = 'Links';

/** The group of the tools that draw a line of their own: point by point, or in one stroke. */
export const DRAW_GROUP = 'Draw';

/** The group of the kinds that carry content rather than a shape: text, an icon, an image. */
export const CONTENT_GROUP = 'Content';

/** The group of the tools that hold other elements: a hull round shapes, a view onto a scene. */
export const CONTAINERS_GROUP = 'Containers';

/**
 * The group of the tools beyond the plain shapes: the card, and the kinds a host's plugins contribute, which a host
 * offers here unless a kind names a group of its own.
 */
export const EXTENSIONS_GROUP = 'Extensions';

/** The fold the link paths share, since a drawing mostly uses one of them. */
export const LINK_FOLD = 'Link';

/** The fold the parametric shapes share: each a recipe of its own, dragged out as a box is. */
export const SHAPE_FOLD = 'Shape';

/** The fold the tools that draw a line point by point share: its segments straight, or bent. */
export const PATH_FOLD = 'Path';

/** The fold the tools that draw in one stroke share: the line as drawn, and the shape read from it. */
export const DRAW_FOLD = 'Stroke';

/** How a flyout lists its tools: one per row with its name, or a grid of icons. */
export type ToolLayout = 'list' | 'grid';

/**
 * A run of palette entries; a group of node kinds may fold into one flyout button when the rail runs out of room, and
 * a `folded` group always does. `layout` is how its flyouts list their tools, the rail's own when unset.
 */
export type ToolGroup<T = Tool> = {
  name: string;
  entries: ToolEntry<T>[];
  collapsible: boolean;
  folded?: boolean;
  layout?: ToolLayout;
};

/** How each group's flyouts list their tools, where not as the rail's: the shapes are known by their icons. */
export const GROUP_LAYOUTS: Readonly<Record<string, ToolLayout>> = { [SHAPES_GROUP]: 'grid' };

/** Node kinds by their `group`, in registry order; kinds without one share the first, unnamed group. */
const nodeGroups = (nodes: NodeRegistry): ToolGroup[] => {
  const groups = new Map<string, ToolEntry[]>();
  for (const def of Object.values(nodes).filter((def) => def.palette !== false)) {
    const name = def.group ?? '';
    groups.set(name, [
      ...(groups.get(name) ?? []),
      {
        tool: { kind: 'node' as const, node: def.type },
        icon: def.icon,
        label: def.name,
        key: def.key,
        ...(def.fold !== undefined ? { fold: def.fold } : {}),
      },
    ]);
  }
  return [...groups.entries()].map(([name, entries]) => ({ name, entries, collapsible: entries.length > 1 }));
};

/**
 * Tool groups: the fixed tools, the shapes, the link paths, the tools that draw a line of their own (a polyline, a
 * stroke), the content kinds (text, an icon), then the other node kinds by group; a tool the scene does not allow
 * (`create`, `link`) is left out rather than offered and silently dropped. Each group folds into a flyout of its own
 * when the rail runs out of room, so no one flyout holds every tool.
 */
export const toolGroups = (nodes: NodeRegistry, links: LinkRegistry, capabilities: Capabilities): ToolGroup[] => {
  const linkEntries: ToolEntry[] = capabilities.link
    ? Object.values(links).map((def) => ({
        tool: { kind: 'link' as const, path: def.type },
        icon: def.icon,
        label: def.name,
        key: def.key,
        fold: LINK_FOLD,
      }))
    : [];
  const groups = capabilities.create ? nodeGroups(nodes) : [];
  // The kinds with no group of their own are the shapes, less the ones that draw a line, which have a group of theirs.
  const plain = groups.find((group) => group.name === '')?.entries ?? [];
  const lineKinds = new Set(
    Object.values(nodes)
      .filter((def) => def.createFromPoints !== undefined || def.freehand !== undefined)
      .map((def) => def.type),
  );
  const isLine = (entry: ToolEntry) => entry.tool.kind === 'node' && lineKinds.has(entry.tool.node);
  const group = (name: string, entries: ToolEntry[]): ToolGroup => ({
    name,
    entries,
    collapsible: entries.length > 1,
    ...(GROUP_LAYOUTS[name] ? { layout: GROUP_LAYOUTS[name] } : {}),
  });
  const named = (name: string) => groups.find((next) => next.name === name)?.entries ?? [];
  const builtin = [SHAPES_GROUP, LINKS_GROUP, DRAW_GROUP, CONTENT_GROUP];
  // A kind that names one of these groups joins it, after the kinds the rail sorts into it.
  return [
    { name: TOOLS_GROUP, entries: BASE, collapsible: false },
    group(SHAPES_GROUP, [...plain.filter((entry) => !isLine(entry)), ...named(SHAPES_GROUP)]),
    group(LINKS_GROUP, [...linkEntries, ...named(LINKS_GROUP)]),
    group(DRAW_GROUP, [...plain.filter(isLine), ...named(DRAW_GROUP)]),
    group(CONTENT_GROUP, named(CONTENT_GROUP)),
    ...groups
      .filter(({ name }) => name !== '' && !builtin.includes(name))
      .map(({ name, entries }) => group(name, entries)),
  ].filter((next) => next.entries.length > 0);
};

/** A group's entries as the rail lays them out flat: single tools, and each run of entries sharing a fold as one group. */
export type ToolRun<T = Tool> = { entry: ToolEntry<T> } | { fold: ToolGroup<T> };

export const foldRuns = <T>(entries: readonly ToolEntry<T>[]): ToolRun<T>[] =>
  entries.reduce<ToolRun<T>[]>((runs, entry) => {
    const last = runs.at(-1);
    if (entry.fold === undefined) {
      return [...runs, { entry }];
    }
    if (last && 'fold' in last && last.fold.name === entry.fold) {
      return [...runs.slice(0, -1), { fold: { ...last.fold, entries: [...last.fold.entries, entry] } }];
    }
    return [...runs, { fold: { name: entry.fold, entries: [entry], collapsible: true } }];
  }, []);

/** Tool entries by group, flat within each. */
export const toolEntries = (nodes: NodeRegistry, links: LinkRegistry, capabilities: Capabilities): ToolEntry[][] =>
  toolGroups(nodes, links, capabilities).map((group) => group.entries);

/** Whether a press on an element selects (and drags) it: with Select, and with a create tool, which makes only on empty space. */
export const pressSelects = (tool: Tool): boolean => tool.kind === 'select' || tool.kind === 'node';

export const sameTool = (left: Tool, right: Tool): boolean =>
  left.kind === 'node'
    ? right.kind === 'node' && left.node === right.node
    : left.kind === 'link'
      ? right.kind === 'link' && left.path === right.path
      : left.kind === right.kind;

/** The tool a key picks, among those the scene allows and the host offers (`allow`; every tool when unset). */
export const toolForKey = (
  nodes: NodeRegistry,
  links: LinkRegistry,
  capabilities: Capabilities,
  key: string,
  allow?: (tool: Tool) => boolean,
): Tool | undefined =>
  toolEntries(nodes, links, capabilities)
    .flat()
    .find((entry) => entry.key !== undefined && entry.key === key.toUpperCase() && (allow?.(entry.tool) ?? true))?.tool;
