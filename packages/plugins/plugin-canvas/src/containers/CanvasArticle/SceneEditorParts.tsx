//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

import {
  type EditorCatalog,
  type EditorProfile,
  FULL_PROFILE,
  SceneEditor,
  SceneRadialMenu,
} from '@dxos/react-ui-canvas-editor';

import { Settings } from '#types';

/** The editor's floating panels over its viewport, drawn over `children`, and its inspector. */
export const SceneEditorParts = ({
  catalogs,
  contextMenu = Settings.DEFAULT_CONTEXT_MENU,
  profile = FULL_PROFILE,
  children,
}: PropsWithChildren<{
  catalogs?: readonly EditorCatalog[];
  contextMenu?: Settings.ContextMenuChoice;
  profile?: EditorProfile;
}>) => (
  <>
    <SceneEditor.Viewport>
      {children}
      <SceneEditor.Navigation />
      <SceneEditor.Tools />
      <SceneEditor.Actions actions={profile.actions} />
      <SceneEditor.Camera />
      <SceneEditor.Display />
      {contextMenu === 'radial' ? <SceneRadialMenu /> : <SceneEditor.ContextMenu />}
      <SceneEditor.Notice />
      <SceneEditor.Timeline />
      {profile.inspector === 'card' && <SceneEditor.Properties group={profile.propertyGroup} />}
    </SceneEditor.Viewport>
    {profile.inspector !== 'card' && <SceneEditor.Inspector catalogs={catalogs} />}
  </>
);
