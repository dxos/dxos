//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';

import { useDocumentHost } from '@dxos/react-ui-canvas/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { translations as uiTranslations } from '@dxos/react-ui/translations';

import { CATALOGS_3D, Editor3D } from '../../dimensions/index.ts';
import { DOCUMENT_3D } from '../../testing/index.ts';

/**
 * Test:
 * 1. Drag orbits the camera, a right or middle drag pans and the wheel zooms; the camera bar fits and resets the view.
 * 2. Click selects a solid, shift-click toggles; the docked inspector shows the selection's properties.
 * 3. The tool rail picks a tool: a box or a cylinder drawn on the ground, a push/pull on a face, a move with the gizmo.
 * 4. Undo is the host's, and this story gives none, so the actions bar's undo stays off.
 */
type StoryArgs = {
  readonly?: boolean;
  docked?: boolean;
};

const Editor = ({ readonly: initialReadonly = false, docked: initialDocked = true }: StoryArgs) => {
  const { document, onIntent, onModelIntent } = useDocumentHost(DOCUMENT_3D);
  const [readonly, setReadonly] = useState(initialReadonly);
  const [docked, setDocked] = useState(initialDocked);
  return (
    <Editor3D.Root
      document={document}
      scene={DOCUMENT_3D.scenes[0]?.id ?? ''}
      onIntent={onIntent}
      onModelIntent={onModelIntent}
      readonly={readonly}
      onReadonlyChange={setReadonly}
      docked={docked}
      onDockedChange={setDocked}
    >
      <Editor3D.Viewport>
        <Editor3D.Navigation />
        <Editor3D.Tools />
        <Editor3D.Actions />
        <Editor3D.Camera />
        <Editor3D.Display />
        <Editor3D.ContextMenu />
      </Editor3D.Viewport>
      <Editor3D.Inspector catalogs={CATALOGS_3D} />
    </Editor3D.Root>
  );
};

/** Keyed on the args, so a changed control opens a new editor there; the in-editor toggles change it from there. */
const DefaultStory = ({ readonly = false, docked = true }: StoryArgs) => (
  <Editor key={`${readonly}:${docked}`} readonly={readonly} docked={docked} />
);

const meta: Meta<StoryArgs> = {
  title: 'ui/react-ui-canvas-editor/components/3d/Editor3D',
  render: DefaultStory,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations: [...uiTranslations, ...formTranslations, ...menuTranslations] },
  argTypes: {
    readonly: { control: 'boolean', description: 'The scene locked, so only select and orbit work' },
    docked: { control: 'boolean', description: 'The inspector docked beside the viewport, or floating over it' },
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** A cluster of solids under the CAD theme, with every part of the 3D editor around it. */
export const Default: Story = {};
