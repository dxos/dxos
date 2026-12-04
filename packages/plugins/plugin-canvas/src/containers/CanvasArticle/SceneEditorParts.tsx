//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

import { type EditorCatalog, SceneEditor, SceneRadialMenu } from '@dxos/react-ui-canvas-editor';

import { Settings } from '#types';

/** The editor's floating panels over its viewport, drawn over `children`, and its inspector. */
export const SceneEditorParts = ({
  catalogs,
  contextMenu = Settings.DEFAULT_CONTEXT_MENU,
  children,
}: PropsWithChildren<{ catalogs?: readonly EditorCatalog[]; contextMenu?: Settings.ContextMenuChoice }>) => (
  <>
    <SceneEditor.Viewport>
      {children}
      <SceneEditor.Navigation />
      <SceneEditor.Tools />
      <SceneEditor.Actions />
      <SceneEditor.Camera />
      <SceneEditor.Display />
      {contextMenu === 'radial' ? <SceneRadialMenu /> : <SceneEditor.ContextMenu />}
      <SceneEditor.Notice />
      <SceneEditor.Timeline />
    </SceneEditor.Viewport>
    <SceneEditor.Inspector catalogs={catalogs} />
  </>
);
