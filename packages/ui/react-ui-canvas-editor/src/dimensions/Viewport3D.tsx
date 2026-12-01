//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type ViewportProps } from '@dxos/react-ui-canvas';
import { Scene3DView, toTheme3D } from '@dxos/react-ui-canvas/3d';
import { type Scene } from '@dxos/scene';

import { Scene3DEditor } from '../components/index.ts';
import { drillPath } from '../editor/index.ts';
import { toTool3D } from './tools3d.ts';

/**
 * The 3D viewport the shared editor draws: Babylon renders and picks, gizmos move the mesh in memory during a drag and
 * write once on release, and every edit reaches the editor as an intent. As a picture it shows the authored view, or
 * where the picture's own zoom bar moved it, under that bar alone.
 */
export const Viewport3D = ({
  document,
  scene,
  editing,
  path = [],
  selection,
  tool,
  readonly,
  picture,
  grid,
  snap,
  axes,
  debug,
  theme,
  parts,
  camera,
  onSelect,
  onIntent,
  onEdit,
  onContextMenu,
  onPartsChange,
  onCameraChange,
  onResize,
  children,
}: ViewportProps<Scene.Camera3D>) => {
  const look = toTheme3D(theme) ?? 'cad';
  if (picture) {
    return (
      <Scene3DView
        document={document}
        scene={scene}
        theme={look}
        grid={false}
        orbit={false}
        camera={camera}
        onFrameDrawn={onResize}
      >
        {children}
      </Scene3DView>
    );
  }
  return (
    <Scene3DEditor
      document={document}
      scene={scene}
      editing={editing}
      selection={selection}
      tool={toTool3D(tool)}
      readonly={readonly}
      theme={look}
      grid={grid}
      snap={snap}
      axes={axes}
      debug={debug}
      parts={parts}
      camera={camera}
      onSelect={onSelect}
      onIntent={onIntent}
      onEdit={(layout) =>
        onEdit(drillPath(path, document.scenes.find((record) => record.id === scene)?.layout ?? layout, layout))
      }
      onContextMenu={onContextMenu}
      onPartsChange={onPartsChange}
      onCameraChange={onCameraChange}
      onResize={onResize}
    >
      {children}
    </Scene3DEditor>
  );
};
