---
'@dxos/react-ui-canvas-editor': minor
---

The standalone 2D editor `CanvasEditor` is renamed `Editor2D` (with `Editor2DRootProps`), and `Editor3D` is new: `SceneEditor` with the 3D config, holding its display and camera as `Editor2D` does. Breaking: import `Editor2D` where you imported `CanvasEditor`; its parts are unchanged. `@dxos/react-ui-canvas/headless` now exports the edge-pan zone, speed and ramp (`EDGE_PAN_ZONE`, `edgeVelocity`), so a test can keep a drag clear of the strip where the canvas pans.
