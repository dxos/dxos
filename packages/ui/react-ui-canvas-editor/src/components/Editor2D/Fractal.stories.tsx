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
// The Varied story draws another fixture: every view holds 2–4 linked views of different sizes, scattered at random
// with the view's id as the seed, down to a last level of linked shapes, so no two levels look alike.
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';

import { type BackgroundGrid, type ViewTree, fromRenderLists2D } from '@dxos/react-ui-canvas';
import { createFractalTree, createVariedTree, useDocumentHost } from '@dxos/react-ui-canvas/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { translations as uiTranslations } from '@dxos/react-ui/translations';
import { type Scene } from '@dxos/scene';

import { Editor2D } from '../../dimensions/index.ts';

/** The drawing: four squares repeating on every level, or views of varied sizes and links, different on each. */
type Fixture = 'fractal' | 'varied';

const FIXTURES: Record<Fixture, (levels: number) => ViewTree> = {
  fractal: createFractalTree,
  varied: createVariedTree,
};

type StoryArgs = {
  fixture: Fixture;
  /** Levels of views below A (before the fractal repeats, or above the varied drawing's shapes). */
  levels: number;
  /** Nested levels drawn live below the open view; deeper ones are summarised. */
  liveDepth: number;
  /** The grid the view starts with; the theme's own when unset. */
  grid?: BackgroundGrid;
  /** How each view scales its scene into its square; `grid` keeps the grid continuous while drilling in. */
  viewScale: Scene.ViewScale;
};

const DefaultStory = ({ fixture, levels, liveDepth, grid, viewScale }: StoryArgs) => {
  const initial = useMemo<Scene.SceneDocument>(() => {
    const tree = FIXTURES[fixture](levels);
    return fromRenderLists2D(tree.views, { root: tree.root });
  }, [fixture, levels]);
  const { document, onIntent, onModelIntent } = useDocumentHost(initial);
  const [backgroundGrid, setBackgroundGrid] = useState<BackgroundGrid | undefined>(grid);
  return (
    <Editor2D.Root
      document={document}
      onIntent={onIntent}
      onModelIntent={onModelIntent}
      backgroundGrid={backgroundGrid}
      onBackgroundGridChange={setBackgroundGrid}
      viewScale={viewScale}
    >
      <Editor2D.Viewport liveDepth={liveDepth} />
      <Editor2D.Navigation />
      <Editor2D.Camera />
      <Editor2D.Tools />
      <Editor2D.Views />
      <Editor2D.Drawing />
    </Editor2D.Root>
  );
};

const meta: Meta<StoryArgs> = {
  title: 'ui/react-ui-canvas-editor/components/2d/Editor2D/Fractal',
  // Keyed on the fixture, levels and grid so any remounts the editor, whose document and grid are made on mount.
  render: (args) => <DefaultStory key={`${args.fixture}:${args.levels}:${args.grid}`} {...args} />,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations: [...uiTranslations, ...formTranslations, ...menuTranslations] },
  argTypes: {
    fixture: {
      control: { type: 'inline-radio' },
      options: ['fractal', 'varied'],
      description: 'Four squares repeating on every level, or linked views of varied sizes, different on each',
    },
    levels: {
      control: { type: 'range', min: 1, max: 5, step: 1 },
      description: 'Levels of views below A',
    },
    grid: {
      control: { type: 'inline-radio' },
      options: ['none', 'dots', 'lines'],
      description: 'The grid the view starts with',
    },
    viewScale: {
      control: { type: 'inline-radio' },
      options: ['fit', 'grid'],
      description:
        'How each view scales its scene into its square: just to fit, or to a power of 4 so the grid stays continuous',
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
  args: { fixture: 'fractal', levels: 4, liveDepth: 3, grid: 'lines', viewScale: 'fit' },
};

/** Three levels of linked views of varied sizes, each laid out from its own id, above a level of linked shapes. */
export const Varied: Story = {
  args: { fixture: 'varied', levels: 3, liveDepth: 3, grid: 'lines', viewScale: 'fit' },
};
