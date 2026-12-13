---
'@dxos/react-ui-experimental': minor
---

Add clouds and night lights to `Diffusion`.

- Clouds: `clouds` (cover) and `cloudOpacity` options and a `cloudMap` prop. The deck draws a supplied cloud image, or procedural weather without one, adds cumulus detail as the camera zooms in, drifts slowly and shadows the ground.
- Night lights: `lights` and `lightsColor` options and a `lightsMap` prop. City lights glow where the sun has set, dimmed under cloud.
- Satellites, their trails and beacons fade with distance from the camera.
