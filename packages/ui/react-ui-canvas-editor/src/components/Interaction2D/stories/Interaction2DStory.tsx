//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { type Meta } from '@storybook/react-vite';
import React, { useContext, useMemo } from 'react';
import { expect, fireEvent, waitFor, within } from 'storybook/test';

import { Canvas, HAND_ICON, SELECT_ICON, type Tool, createCanvasAtoms } from '@dxos/react-ui-canvas';
import { useDocumentHost } from '@dxos/react-ui-canvas/testing';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { DOCUMENT_2D } from '../../../testing/index.ts';

const TOOLS: readonly { tool: Tool; icon: string; label: string }[] = [
  { tool: { kind: 'select' }, icon: SELECT_ICON, label: 'Select' },
  { tool: { kind: 'hand' }, icon: HAND_ICON, label: 'Pan' },
  { tool: { kind: 'node', node: 'rect' }, icon: 'ph--square--regular', label: 'Box' },
  { tool: { kind: 'link', path: 'ortho' }, icon: 'ph--flow-arrow--regular', label: 'Link' },
];

/**
 * 2D's interaction layer with no editor round it, the counterpart of `Interaction3D`'s story: `Canvas.Root` with its
 * pointer machine and keys over the board fixture (boxes A, B and C, a note, links A→B and B→C), and only a tool bar.
 * The selection is on the root as `data-selection`, sorted, for the tests to read.
 */
export const DefaultStory = () => {
  const registry = useContext(RegistryContext);
  const { document, onIntent, onModelIntent } = useDocumentHost(DOCUMENT_2D);
  const scene = DOCUMENT_2D.scenes[0];
  const atoms = useMemo(() => createCanvasAtoms(scene?.layout ?? ''), [scene]);
  const tool = useAtomValue(atoms.tool);
  const selection = useAtomValue(atoms.selection);
  return (
    <div
      className='dx-fill flex flex-col'
      data-testid='interaction-2d'
      data-selection={[...selection].sort().join(' ')}
    >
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

export const storyMeta = {
  render: DefaultStory,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
} satisfies Omit<Meta<typeof DefaultStory>, 'title'>;

export type Point = { x: number; y: number };

export type Keys = { shiftKey?: boolean; altKey?: boolean; metaKey?: boolean };

/**
 * Waits for the board to draw and returns what a test drives it with: points are client pixels, and the selection is
 * read off the story's root.
 */
export const harness = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const root = await canvas.findByTestId('interaction-2d');
  const view = await canvas.findByTestId('scene-view');
  const node = (id: string) => view.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
  await waitFor(() => expect(node('c')).not.toBeNull());
  const rect = (id: string) => {
    const element = node(id);
    if (!element) {
      throw new Error(`No node ${id}.`);
    }
    return element.getBoundingClientRect();
  };
  const centre = (id: string): Point => {
    const { left, top, width, height } = rect(id);
    return { x: left + width / 2, y: top + height / 2 };
  };
  const at = ({ x, y }: Point, keys: Keys = {}) => ({ clientX: x, clientY: y, button: 0, pointerId: 1, ...keys });
  /** The element a press at `point` lands on: the node there, or the view itself. */
  const under = (point: Point) => {
    const hit = document.elementFromPoint(point.x, point.y);
    return hit && view.contains(hit) ? hit : view;
  };
  /** Presses at `from`, moves through the middle to `to`, and releases there, with the keys given held. */
  const drag = async (from: Point, to: Point, keys: Keys = {}) => {
    await press(from, to, keys);
    await fireEvent.pointerUp(view, at(to, keys));
  };
  /** As `drag`, but leaves the pointer down at `to`. */
  const press = async (from: Point, to: Point, keys: Keys = {}) => {
    await fireEvent.pointerDown(under(from), { ...at(from, keys), buttons: 1 });
    await fireEvent.pointerMove(view, { ...at({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, keys), buttons: 1 });
    await fireEvent.pointerMove(view, { ...at(to, keys), buttons: 1 });
  };
  const click = (point: Point, keys: Keys = {}) => drag(point, point, keys);
  const selection = () => root.dataset.selection ?? '';
  const nodes = () =>
    [...view.querySelectorAll('[data-node-id]')].map((element) => element.getAttribute('data-node-id'));
  const links = () =>
    [...view.querySelectorAll('[data-link-id]')].map((element) => element.getAttribute('data-link-id'));
  return { canvas, root, view, node, rect, centre, at, drag, press, click, selection, nodes, links };
};
