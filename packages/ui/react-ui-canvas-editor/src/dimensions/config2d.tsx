//
// Copyright 2026 DXOS.org
//

import React, { type ComponentType } from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import {
  type Camera,
  type CanvasServices,
  constrain2D,
  defaultThemeRegistry,
  drawnLists2D,
  drawnWrites,
  enclose,
  gridPitch,
  modelIntentOf,
  useCanvasServices,
} from '@dxos/react-ui-canvas';
import { DEFAULT_GRID, MAJOR_GRID, findLayout } from '@dxos/scene';

import { CanvasPropertiesForm, type CanvasPropertiesProps } from '../components/index.ts';
import {
  type DimensionConfig,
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
  const Properties2D = () => {
    const canvas = useCanvasServices('Properties2D');
    const host = useProperties?.(canvas) ?? {};
    return <CanvasPropertiesForm {...host} />;
  };
  Properties2D.displayName = 'Properties2D';
  return Properties2D;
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
    run: ({ document, layout, selection, onIntent, onModelIntent, select }) => {
      const { lists } = drawnLists2D(document);
      const view = lists.find((list) => list.id === layout);
      const stored = findLayout(document, layout);
      if (!view) {
        return;
      }
      let index = 1;
      while (view.nodes[`hull-${index}`] !== undefined || view.links[`hull-${index}`] !== undefined) {
        index++;
      }
      const id = `hull-${index}`;
      const next = enclose(
        view,
        selection,
        id,
        stored?.dim === '2d' ? { lattice: stored.lattice, grid: gridPitch(stored) } : {},
      );
      if (!next) {
        return;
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
      select([id]);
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
