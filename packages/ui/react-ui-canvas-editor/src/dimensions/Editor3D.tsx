//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback, useState } from 'react';

import { Scene } from '@dxos/scene';

import {
  type EditorDisplay,
  LayersSection,
  ObjectsSection,
  PropertiesSection,
  SceneEditor,
  type SceneEditorRootProps,
  ViewsSection,
} from '../editor/index.ts';
import { config3d } from './config3d.tsx';

export type Editor3DRootProps = Omit<
  SceneEditorRootProps<Scene.Camera3D>,
  'config' | 'display' | 'camera' | 'authoredCamera'
> & {
  /** The look the editor opens with; the display panel changes it from there unless the host passes `onDisplayChange`. */
  display?: Partial<EditorDisplay>;
};

const isCamera3D = Schema.is(Scene.Camera3D);

const DEFAULT_DISPLAY: EditorDisplay = { theme: 'cad', grid: true, snap: true, guides: true, axes: false };

/**
 * The shared scene editor with the 3D config, the counterpart of `Editor2D`: it holds the display and the camera itself,
 * starting from the scene's own camera, so a host passes only its document and intents.
 */
const Editor3DRoot = ({ display: initialDisplay, onDisplayChange, onCameraChange, ...props }: Editor3DRootProps) => {
  const scene = props.document.scenes.find((record) => record.id === props.scene);
  const authored = isCamera3D(scene?.camera) ? scene.camera : undefined;
  // The scene's own look, which a cleared theme pick returns to.
  const sceneTheme = scene?.theme ?? DEFAULT_DISPLAY.theme;
  const [display, setDisplay] = useState<EditorDisplay>(() => ({
    ...DEFAULT_DISPLAY,
    ...initialDisplay,
    theme: initialDisplay?.themeOverride ?? initialDisplay?.theme ?? sceneTheme,
  }));
  const [camera, setCamera] = useState<Scene.Camera3D>();
  const handleDisplayChange = useCallback(
    (next: Partial<EditorDisplay>) => {
      setDisplay((current) => ({
        ...current,
        ...next,
        ...('themeOverride' in next ? { theme: next.themeOverride ?? sceneTheme } : {}),
      }));
      onDisplayChange?.(next);
    },
    [onDisplayChange, sceneTheme],
  );
  const handleCameraChange = useCallback(
    (next: Scene.Camera3D) => {
      setCamera(next);
      onCameraChange?.(next);
    },
    [onCameraChange],
  );
  return (
    <SceneEditor.Root
      {...props}
      config={config3d}
      display={display}
      onDisplayChange={handleDisplayChange}
      camera={camera}
      authoredCamera={authored}
      onCameraChange={handleCameraChange}
    />
  );
};

Editor3DRoot.displayName = 'Editor3D.Root';

/** The 3D editor: `SceneEditor` with the 3D config, its parts named as `Editor2D`'s are (COMMON-CORE J.1). */
export const Editor3D = {
  Root: Editor3DRoot,
  Viewport: SceneEditor.Viewport,
  Navigation: SceneEditor.Navigation,
  Actions: SceneEditor.Actions,
  Camera: SceneEditor.Camera,
  Display: SceneEditor.Display,
  Tools: SceneEditor.Tools,
  ContextMenu: SceneEditor.ContextMenu,
  Inspector: SceneEditor.Inspector,
  Properties: PropertiesSection,
  Views: ViewsSection,
  Layers: LayersSection,
  Objects: ObjectsSection,
};
