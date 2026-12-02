---
'@dxos/react-ui-canvas-editor': minor
---

The standalone 2D editor `CanvasEditor` is renamed `Editor2D` (with `Editor2DRootProps`), and `Editor3D` is new: `SceneEditor` with the 3D config, holding its display and camera as `Editor2D` does. Breaking: import `Editor2D` where you imported `CanvasEditor`; its parts are unchanged.
