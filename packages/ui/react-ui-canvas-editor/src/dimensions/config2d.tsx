//
// Copyright 2026 DXOS.org
//

import React, { type ComponentType } from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import {
  type Camera,
  type CanvasServices,
  type EncloseOptions,
  type RenderList2D,
  constrain2D,
  defaultThemeRegistry,
  drawnLists2D,
  drawnWrites,
  enclose,
  gridPitch,
  hullDescendants,
  joinHull,
  modelIntentOf,
  useCanvasServices,
} from '@dxos/react-ui-canvas';
import { DEFAULT_GRID, MAJOR_GRID, findLayout, isHullNode } from '@dxos/scene';

import { CanvasPropertiesForm, type CanvasPropertiesProps } from '../components/index.ts';
import {
  type DimensionConfig,
  type ExtraCommandContext,
  type ExtraCommandDef,
  type LibraryItem,
  type PropertyFormProps,
} from '../editor/index.ts';
import { copySvgAsImage, layoutSvg } from './copy-image.ts';
import { type Dimension2DOptions, createDimension2D } from './dimension2d.tsx';
import { SOLID_COMMANDS } from './solid-commands.ts';
import { toolDragData2D, tools2D, typeIcons2D } from './tools2d.ts';

/** What the host adds to the 2D Properties form (its database, reference options, per-selection overrides). */
export type UseProperties2D = (canvas: CanvasServices) => CanvasPropertiesProps;

/** The 2D Properties form: the canvas's own form over the selection's types (ports, link ends, line type, a frame's object and role, …). */
const createPropertyForm2D = (useProperties?: UseProperties2D): ComponentType<PropertyFormProps> => {
  const Properties2D = ({ group }: PropertyFormProps) => {
    const canvas = useCanvasServices('Properties2D');
    const host = useProperties?.(canvas) ?? {};
    return <CanvasPropertiesForm {...host} group={group} />;
  };
  Properties2D.displayName = 'Properties2D';
  return Properties2D;
};

/**
 * Applies `edit` to the open layout as the engine draws it, and writes what changed back as intents, each hull closed
 * into its group. False when the edit makes nothing.
 */
const editDrawn = (
  { document, layout, onIntent, onModelIntent }: ExtraCommandContext,
  edit: (view: RenderList2D, options: EncloseOptions) => RenderList2D | undefined,
): boolean => {
  const { lists } = drawnLists2D(document);
  const view = lists.find((list) => list.id === layout);
  const stored = findLayout(document, layout);
  const next = view && edit(view, stored?.dim === '2d' ? { lattice: stored.lattice, grid: gridPitch(stored) } : {});
  if (!view || !next || next === view) {
    return false;
  }
  const lists2D = Object.fromEntries(lists.map((list) => [list.id, list]));
  const model = stored?.dim === '2d' ? stored.model : undefined;
  for (const write of drawnWrites(document, lists2D, { ...lists2D, [layout]: next })) {
    if (write.kind === 'layout') {
      onIntent(write.layout, write.intent);
    } else if (model !== undefined) {
      onModelIntent(modelIntentOf(write, model));
    }
  }
  return true;
};

/** The 2D editor's commands on a selection: its own, and the solid booleans it shares with 3D. */
const COMMANDS_2D: readonly ExtraCommandDef[] = [
  {
    // An image rather than the `.dx` text Copy writes, so a chat or a document pastes the drawing as it looks.
    id: 'copy-image',
    label: 'Copy as image',
    icon: 'ph--image--regular',
    enabled: () => true,
    locked: true,
    run: ({ document, layout, selection }) => {
      const svg = layoutSvg(document, layout, selection);
      return svg === undefined ? undefined : EffectEx.runPromise(copySvgAsImage(svg));
    },
  },
  {
    // The Hull tool's own name and icon: the tool draws a hull round shapes and this makes one of the selection, and
    // both are the one operation (`encloseIn`), so they hold the same shapes the same way.
    id: 'hull',
    label: 'Hull',
    icon: 'ph--bounding-box--regular',
    enabled: ({ selection }) => selection.length > 0,
    // Stored as a group of the shapes, as the Group command would store it.
    run: (context) => {
      const { selection, select } = context;
      let id = '';
      const made = editDrawn(context, (view, options) => {
        let index = 1;
        while (view.nodes[`hull-${index}`] !== undefined || view.links[`hull-${index}`] !== undefined) {
          index++;
        }
        id = `hull-${index}`;
        return enclose(view, selection, id, options);
      });
      if (made) {
        select([id]);
      }
    },
  },
  {
    // The selection names the hull, since a command takes no argument: the one hull selected takes the other shapes.
    id: 'hull-add',
    label: 'Add to hull',
    icon: 'ph--arrow-square-in--regular',
    enabled: ({ selection }) => selection.length > 1,
    run: (context) => {
      const { selection, notify } = context;
      const added = editDrawn(context, (view, { lattice }) => {
        const nodes = Object.values(view.nodes);
        const hulls = selection.filter((id) => view.nodes[id] !== undefined && isHullNode(view.nodes[id]));
        // A hull inside another selected one is a shape going in, not the hull taking them.
        const inner = new Set(hulls.flatMap((id) => hullDescendants(nodes, id).map((node) => node.id)));
        const holders = hulls.filter((id) => !inner.has(id));
        const [hull] = holders;
        return holders.length === 1
          ? joinHull(
              view,
              selection.filter((id) => id !== hull),
              hull,
              lattice,
            )
          : undefined;
      });
      if (!added) {
        notify('Select one hull and the shapes to add to it.');
      }
    },
  },
  {
    // One level out: a shape in a hull inside another goes into the outer one, as dragging it just past its border does.
    id: 'hull-remove',
    label: 'Remove from hull',
    icon: 'ph--arrow-square-out--regular',
    enabled: ({ selection }) => selection.length > 0,
    run: (context) => {
      // Each shape's hull is read before any moves, so a selected hull leaving its own hull does not take its members
      // two levels out.
      editDrawn(context, (view, { lattice }) =>
        context.selection.reduce((next, id) => {
          const parent = view.nodes[id]?.parent;
          const holder = parent === undefined ? undefined : view.nodes[parent];
          return holder && isHullNode(holder) ? joinHull(next, [id], holder.parent, lattice) : next;
        }, view),
      );
    },
  },
  ...SOLID_COMMANDS,
];

/**
 * The 2D editor's config: react-ui-canvas's engine as the dimension, the canvas palette's tools, steps on the grid, the
 * canvas themes as looks and the canvas's own Properties form. A host passes its node types, mode and generators.
 */
export const createConfig2D = ({
  useProperties,
  library,
  ...options
}: Dimension2DOptions & {
  useProperties?: UseProperties2D;
  /** The host's library objects, as the rail's library tool offers them; none yet in 2D. */
  library?: readonly LibraryItem[];
} = {}): DimensionConfig<Camera> => {
  const constrain = options.constrain ?? constrain2D;
  return {
    dim: '2d',
    create: createDimension2D({ ...options, constrain }),
    tools: tools2D(options.nodes),
    icons: typeIcons2D(options.nodes),
    library,
    toolDragData: toolDragData2D,
    geometry: {
      // One major cell aside per paste, as the canvas has always offset a duplicate.
      pasteOffset: (pasted) => ({ x: pasted * MAJOR_GRID, y: pasted * MAJOR_GRID }),
      snap: { move: DEFAULT_GRID, rotate: 15 },
    },
    display: {
      themes: Object.values(defaultThemeRegistry.themes).map(({ id, name, mode }) => ({
        id,
        label: name,
        ...(mode ? { mode } : {}),
      })),
      registry: defaultThemeRegistry,
      grids: ['lines', 'dots'],
      guides: true,
    },
    propertyForm: createPropertyForm2D(useProperties),
    propertyFormSelection: true,
    commands: COMMANDS_2D,
    constrain,
  };
};

/** The 2D config with the default node types. */
export const config2d = createConfig2D();
