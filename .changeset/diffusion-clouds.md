---
'@dxos/react-ui-experimental': minor
---

Add clouds, night lights and flights to `Diffusion`.

- Clouds: `clouds` (cover) and `cloudOpacity` options and a `cloudMap` prop. The deck draws a supplied cloud image, or procedural weather without one, adds cumulus detail as the camera zooms in, drifts slowly and shadows the ground.
- Night lights: `lights` and `lightsColor` options and a `lightsMap` prop. City lights glow where the sun has set, dimmed under cloud.
- Flights replace satellites: aircraft fly great-circle routes between 40 major airports, climbing to an arc whose height grows with the route's length, and take another route out of each airport they reach. They fade with distance from the camera. `satellites`, `satelliteColor` and `satelliteSpeed` are renamed `flights`, `flightColor` and `flightSpeed`; the speed is now a multiple of `rotation`, so flights stop when the globe stops (about 0.5 matches a real airliner).
