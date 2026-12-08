//
// Copyright 2026 DXOS.org
//

//
// A drawing that repeats as it is zoomed into. Scene A holds four views, A1 to A4, in a two-by-two grid; each of them
// holds four of its own (A1-1 to A1-4) laid out the same way, down to `levels` levels. Every view on the last level
// holds A1 to A4 again, so the drawing has no bottom: zooming through the levels reaches the first views again.
//
// 1. Zoom into a square until it fills the view: the canvas opens it, and its four squares are drawn inside.
// 2. Keep zooming: after `levels` levels the breadcrumb names A1 to A4 again, and the zoom goes on.
// 3. Zoom out, or press Escape or a breadcrumb, to go back up.
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';

import { DEFAULT_LAYER, type RenderList2D, fromRenderLists2D } from '@dxos/react-ui-canvas';
import { useDocumentHost } from '@dxos/react-ui-canvas/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { translations as uiTranslations } from '@dxos/react-ui/translations';
import { MAJOR_GRID, type Scene, type ViewId, type ViewNode } from '@dxos/scene';

import { Editor2D } from '../../dimensions/index.ts';

const ROOT: ViewId = 'A';

/** A square's side and the gap between squares, both whole major grid cells so the squares sit on the grid. */
const SIDE = 6 * MAJOR_GRID;
const GAP = MAJOR_GRID;

/** The four places of a two-by-two grid about the origin, in reading order. */
const QUADRANTS = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: 1, y: 1 },
] as const;

/** One hue per place in the grid, so a square's colour says which of its parent's four it is at every level. */
const HUES = ['blue', 'teal', 'amber', 'violet'] as const;

/** A view whose four squares open `scenes`, the n-th square in the n-th place of the grid. */
const view = (id: ViewId, scenes: readonly ViewId[]): RenderList2D => {
  const offset = (SIDE + GAP) / 2;
  const nodes = scenes.map((scene, index): ViewNode => ({
    kind: 'view',
    id: scene,
    z: `a${index}`,
    layer: DEFAULT_LAYER.id,
    center: { x: QUADRANTS[index].x * offset, y: QUADRANTS[index].y * offset },
    size: { width: SIDE, height: SIDE },
    scene,
    overrides: { color: HUES[index] },
  }));
  return {
    id,
    name: id,
    nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
    links: {},
    layers: { [DEFAULT_LAYER.id]: DEFAULT_LAYER },
  };
};

/**
 * Scene A and its views, `levels` deep: A's children are A1 to A4, and a child of `id` is `id-1` to `id-4`. A view on
 * the last level opens A1 to A4 rather than children of its own, which closes the drawing on itself.
 */
const createFractal = (levels: number): RenderList2D[] => {
  const top = QUADRANTS.map((_, index) => `${ROOT}${index + 1}`);
  const lists: RenderList2D[] = [view(ROOT, top)];
  const visit = (id: ViewId, level: number) => {
    if (level === levels) {
      lists.push(view(id, top));
      return;
    }
    const children = QUADRANTS.map((_, index) => `${id}-${index + 1}`);
    lists.push(view(id, children));
    children.forEach((child) => visit(child, level + 1));
  };
  top.forEach((id) => visit(id, 1));
  return lists;
};

type StoryArgs = {
  /** Levels of views below A before the drawing repeats. */
  levels: number;
  /** Nested levels drawn live below the open view; deeper ones are summarised. */
  liveDepth: number;
};

const DefaultStory = ({ levels, liveDepth }: StoryArgs) => {
  const initial = useMemo<Scene.SceneDocument>(
    () => fromRenderLists2D(createFractal(levels), { root: ROOT }),
    [levels],
  );
  const { document, onIntent, onModelIntent } = useDocumentHost(initial);
  return (
    <Editor2D.Root document={document} onIntent={onIntent} onModelIntent={onModelIntent}>
      <Editor2D.Viewport liveDepth={liveDepth} />
      <Editor2D.Navigation />
      <Editor2D.Camera />
      <Editor2D.Tools />
      {/* No Views panel: its tree expands every path through the cycle, which grows exponentially with `levels`. */}
    </Editor2D.Root>
  );
};

const meta: Meta<StoryArgs> = {
  title: 'ui/react-ui-canvas-editor/components/2d/Editor2D/Fractal',
  // Keyed on the levels so a new drawing remounts the editor, whose document is made on mount.
  render: (args) => <DefaultStory key={args.levels} {...args} />,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations: [...uiTranslations, ...formTranslations, ...menuTranslations] },
  argTypes: {
    levels: {
      control: { type: 'range', min: 1, max: 5, step: 1 },
      description: 'Levels of views below A before the drawing repeats',
    },
    liveDepth: {
      control: { type: 'range', min: 0, max: 4, step: 1 },
      description: 'Nested levels rendered live below the open view; deeper portals are previews',
    },
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** Four levels of views below A; the last level opens A1 to A4 again. */
export const Default: Story = {
  args: { levels: 4, liveDepth: 3 },
};
