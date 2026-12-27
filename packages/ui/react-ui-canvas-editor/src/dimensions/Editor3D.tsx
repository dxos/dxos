//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback, useMemo, useState } from 'react';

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
  // Read each render, so a scene whose theme changes under an open editor draws its new look.
  const sceneTheme = scene?.theme ?? DEFAULT_DISPLAY.theme;
  // The host's starting look holds until the viewer picks one; a cleared pick then falls back to the scene's.
  const [startTheme, setStartTheme] = useState(initialDisplay?.theme);
  const [choices, setChoices] = useState<Partial<EditorDisplay>>(() => ({ ...initialDisplay }));
  const display = useMemo<EditorDisplay>(
    () => ({ ...DEFAULT_DISPLAY, ...choices, theme: choices.themeOverride ?? startTheme ?? sceneTheme }),
    [choices, startTheme, sceneTheme],
  );
  const [camera, setCamera] = useState<Scene.Camera3D>();
  const handleDisplayChange = useCallback(
    (next: Partial<EditorDisplay>) => {
      setChoices((current) => ({ ...current, ...next }));
      if ('themeOverride' in next) {
        setStartTheme(undefined);
      }
      onDisplayChange?.(next);
    },
    [onDisplayChange],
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
