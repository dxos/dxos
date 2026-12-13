---
'@dxos/react-ui-experimental': minor
---

Add clouds, night lights, flights and a real sun to `Diffusion`.

- Clouds: `clouds` (cover) and `cloudOpacity` options and a `cloudMap` prop. The deck draws a supplied cloud image, or procedural weather without one, adds cumulus detail as the camera zooms in, drifts slowly and shadows the ground.
- Night lights: `lights` and `lightsColor` options and a `lightsMap` prop. City lights glow where the sun has set, dimmed under cloud.
- Flights replace satellites: aircraft fly great-circle routes between 40 major airports, climbing to an arc whose height grows with the route's length, and take another route out of each airport they reach. They fade with distance from the camera, and every flight blinks a red anti-collision beacon. `satellites`, `satelliteColor` and `satelliteSpeed` are renamed `flights`, `flightColor` and `flightSpeed`, and the `SatelliteOptions`, `SatelliteLayer`, `MAX_SATELLITES` and `createSatelliteLayer` exports are removed in favour of `FlightOptions`, `FlightLayer`, `MAX_FLIGHTS` and `createFlightLayer`; `flightSpeed` is a multiple of an airliner's 900 km/h in simulated time, so flights stop with the clock.
- Dragging turns the globe about its own centre and polar axis, so a sideways drag spins it along the equator; shift-drag or right-drag moves the globe on screen without changing that pivot. A `loading` prop keeps the globe hidden until its maps arrive, then fades it in. `DiffusionView` drops `target` for an explicit screen `offset`; `DiffusionScene.getView`/`setView` and an `onScene` prop read and set the camera.
- Sun and time: the `rotation` option is replaced by `time` (ms since the Unix epoch) and `timeScale` (simulated seconds per real second). The sun's direction follows Earth's place on its orbit for that date, the globe turns to its sidereal angle for that time, and the axis keeps its 23.44° tilt, so seasons and day and night land where they really are; the sun is drawn as a glow in the sky. A new `solar` module exports `solarPosition`, `subsolarPoint`, `zonedTime`, `formatZoned` and `OBLIQUITY`.
