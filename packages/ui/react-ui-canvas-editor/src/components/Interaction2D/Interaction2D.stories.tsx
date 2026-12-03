//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useContext, useMemo } from 'react';

import { Canvas, HAND_ICON, SELECT_ICON, type Tool, createCanvasAtoms } from '@dxos/react-ui-canvas';
import { useDocumentHost } from '@dxos/react-ui-canvas/testing';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { DOCUMENT_2D } from '../../testing/index.ts';

const TOOLS: readonly { tool: Tool; icon: string; label: string }[] = [
  { tool: { kind: 'select' }, icon: SELECT_ICON, label: 'Select' },
  { tool: { kind: 'hand' }, icon: HAND_ICON, label: 'Pan' },
  { tool: { kind: 'node', node: 'box' }, icon: 'ph--square--regular', label: 'Box' },
  { tool: { kind: 'link', path: 'ortho' }, icon: 'ph--flow-arrow--regular', label: 'Link' },
];

/**
 * Test:
 * 1. Click selects a box, shift-click toggles, and a drag on empty canvas sweeps a marquee; Escape backs out.
 * 2. The Box tool draws a box where it is dragged out; the Link tool links two boxes.
 * 3. A drag pans with the Pan tool or with the command key held; the wheel zooms.
 */
const DefaultStory = () => {
  const registry = useContext(RegistryContext);
  const { document, onIntent, onModelIntent } = useDocumentHost(DOCUMENT_2D);
  const scene = DOCUMENT_2D.scenes[0];
  const atoms = useMemo(() => createCanvasAtoms(scene?.layout ?? ''), [scene]);
  const tool = useAtomValue(atoms.tool);
  return (
    <div className='dx-fill flex flex-col'>
      <Toolbar.Root>
        {TOOLS.map((entry) => (
          <Button.Root
            key={entry.label}
            variant={JSON.stringify(entry.tool) === JSON.stringify(tool) ? 'primary' : 'ghost'}
            iconOnly
            icon={entry.icon}
            label={entry.label}
            data-testid={`tool-${entry.label.toLowerCase()}`}
            onClick={() => registry.set(atoms.tool, entry.tool)}
          />
        ))}
      </Toolbar.Root>
      <Canvas.Root
        document={document}
        scene={scene?.id}
        atoms={atoms}
        onIntent={onIntent}
        onModelIntent={onModelIntent}
      >
        <Canvas.Viewport />
      </Canvas.Root>
    </div>
  );
};

const meta: Meta<typeof DefaultStory> = {
  title: 'ui/react-ui-canvas-editor/components/2d/Interaction2D',
  render: DefaultStory,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
};

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * 2D's interaction layer with no editor round it, the counterpart of `Interaction3D`: `Canvas.Root` and its pointer
 * machine and keys over the board fixture, with only a tool bar.
 */
export const Default: Story = {};
