//
// Copyright 2026 DXOS.org
//

import { type Meta } from '@storybook/react-vite';
import React, { useState } from 'react';

import { useDocumentHost } from '@dxos/react-ui-canvas/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { translations as uiTranslations } from '@dxos/react-ui/translations';

import { CATALOGS_3D, Editor3D } from '../../dimensions/index.ts';
import { DOCUMENT_3D } from '../../testing/index.ts';

export type StoryArgs = {
  readonly?: boolean;
  docked?: boolean;
  /** The theme the editor opens with; the scene's own when unset. */
  theme?: string;
};

const Editor = ({ readonly: initialReadonly = false, docked: initialDocked = true, theme }: StoryArgs) => {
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
      display={theme === undefined ? undefined : { theme }}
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
export const DefaultStory = ({ readonly = false, docked = true, theme }: StoryArgs) => (
  <Editor key={`${readonly}:${docked}:${theme}`} readonly={readonly} docked={docked} theme={theme} />
);

export const storyMeta = {
  render: DefaultStory,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations: [...uiTranslations, ...formTranslations, ...menuTranslations] },
} satisfies Omit<Meta<StoryArgs>, 'title'>;
