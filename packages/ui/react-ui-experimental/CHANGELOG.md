# @dxos/react-ui-experimental

## 0.18.0

### Minor Changes

- ed258ce: Add clouds, night lights, flights and a real sun to `Diffusion`.
  
  - Clouds: `clouds` (cover) and `cloudOpacity` options and a `cloudMap` prop. The deck draws a supplied cloud image, or procedural weather without one, adds cumulus detail as the camera zooms in, drifts slowly and shadows the ground.
  - Night lights: `lights` and `lightsColor` options and a `lightsMap` prop. City lights glow where the sun has set, dimmed under cloud.
  - Flights replace satellites: aircraft fly great-circle routes between 40 major airports, climbing to an arc whose height grows with the route's length, and take another route out of each airport they reach. They fade with distance from the camera, and every flight blinks a red anti-collision beacon. `satellites`, `satelliteColor` and `satelliteSpeed` are renamed `flights`, `flightColor` and `flightSpeed`, and the `SatelliteOptions`, `SatelliteLayer`, `MAX_SATELLITES` and `createSatelliteLayer` exports are removed in favour of `FlightOptions`, `FlightLayer`, `MAX_FLIGHTS` and `createFlightLayer`; `flightSpeed` is a multiple of an airliner's 900 km/h in simulated time, so flights stop with the clock.
  - Dragging turns the globe about its own centre and polar axis, so a sideways drag spins it along the equator; shift-drag or right-drag moves the globe on screen without changing that pivot. A `loading` prop keeps the globe hidden until its maps arrive, then fades it in. `DiffusionView` drops `target` for an explicit screen `offset`; `DiffusionScene.getView`/`setView` and an `onScene` prop read and set the camera.
  - Sun and time: the `rotation` option is replaced by `time` (ms since the Unix epoch) and `timeScale` (simulated seconds per real second). The sun's direction follows Earth's place on its orbit for that date, the globe turns to its sidereal angle for that time, and the axis keeps its 23.44° tilt, so seasons and day and night land where they really are; the sun is drawn as a glow in the sky. A `location` option pans the camera over a place whenever it changes, and `pin` turns the camera with the globe so that place stays in view. A new `solar` module exports `solarPosition`, `subsolarPoint`, `zonedTime`, `formatZoned` and `OBLIQUITY`, and `globeDirection` maps latitude and longitude onto the globe; `DiffusionScene.getTime` reads the moment the clock has reached.
- 04cf4bc: Add `Diffusion`, a three.js globe grown by Gray-Scott reaction-diffusion, with a single-scattering atmosphere and satellites on low orbits. Callers can supply a land mask, a true-colour image and an elevation map; the package's Earth story shows this with NASA imagery, which ships with the story only.

### Patch Changes

- Updated dependencies [1aaee09]
- Updated dependencies [695e9c0]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [37c0c6c]
- Updated dependencies [bd603b7]
- Updated dependencies [d3c40db]
- Updated dependencies [b11bcdc]
- Updated dependencies [5a43453]
- Updated dependencies [0d5f1c0]
  - @dxos/react-ui@0.18.0
  - @dxos/log@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- 85131cc: Calls can be filled with simulated participants played from video files, including a timed screenshare, transcript lines and an agent avatar driven by an audio-only participant's voice, through the `setSimulatedParticipants` operation; call tiles now autoplay where the browser blocks unmuted video, and the transcript view no longer repeats its last line as a feed grows.

  `@dxos/react-ui-experimental` adds the `Avatar` namespace: voice-driven visualizations (orb, chaos, kube, spectrum and ink variants) picked by id with config overrides, with audio and scripted signal providers. `Chaos` and the newly exported `Kube` are rewritten on plain three.js and shared with the avatars: `shaderPresets` becomes `chaosPresets`, `ChaosOptions.color` is a hex string, and `Chaos` drops its `debug` prop.

### Patch Changes

- Updated dependencies [cb058b9]
- Updated dependencies [df16fba]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [2176f79]
- Updated dependencies [9d66bcd]
- Updated dependencies [b15e5c3]
- Updated dependencies [17a9e75]
- Updated dependencies [0166448]
- Updated dependencies [f86f10e]
- Updated dependencies [80818bc]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [7da5d17]
- Updated dependencies [ca2a4a8]
- Updated dependencies [b8e76f9]
- Updated dependencies [7e07e49]
- Updated dependencies [9f2cacf]
- Updated dependencies [8a66e4e]
- Updated dependencies [d00cc85]
- Updated dependencies [10b3963]
- Updated dependencies [1a0fff1]
- Updated dependencies [e67aa80]
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/util@0.16.0
  - @dxos/ui-theme@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1b33a84]
- Updated dependencies [55bdf55]
- Updated dependencies [25af912]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
  - @dxos/react-ui@0.15.0
  - @dxos/util@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0
  - @dxos/ui-theme@0.15.0
  - @dxos/ui-types@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [b07f49f]
  - @dxos/react-ui@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/util@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d2a6aad]
- Updated dependencies [cb1e218]
- Updated dependencies [7d222fc]
- Updated dependencies [e99ee70]
- Updated dependencies [1894fc1]
- Updated dependencies [1b37aa8]
- Updated dependencies [321c99f]
- Updated dependencies [49731e1]
  - @dxos/react-ui@0.13.0
  - @dxos/util@0.13.0
  - @dxos/log@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/node-std@0.13.0
  - @dxos/ui-theme@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [6a457ac]
- Updated dependencies [96f94c2]
- Updated dependencies [c020513]
- Updated dependencies [9714c75]
- Updated dependencies [2d58ea5]
- Updated dependencies [bd6ba8e]
- Updated dependencies [5262408]
- Updated dependencies [d194929]
- Updated dependencies [557e243]
- Updated dependencies [b63506b]
- Updated dependencies [6af89f4]
- Updated dependencies [d770fe7]
- Updated dependencies [ab56cfe]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [2e4c299]
- Updated dependencies [813069c]
- Updated dependencies [967b130]
- Updated dependencies [098a0bb]
- Updated dependencies [818a096]
- Updated dependencies [4aa6a33]
- Updated dependencies [9d2466a]
- Updated dependencies [557e243]
- Updated dependencies [29543ca]
- Updated dependencies [08cddf6]
- Updated dependencies [a04ab6e]
- Updated dependencies [d4b4919]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [306f50d]
- Updated dependencies [b7822a7]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [1d6f730]
- Updated dependencies [fc83abd]
- Updated dependencies [178bc6d]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [6fed038]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
- Updated dependencies [32584c9]
- Updated dependencies [631df48]
- Updated dependencies [e8088ea]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [4da1052]
  - @dxos/ui-theme@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/util@0.12.0
  - @dxos/log@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/invariant@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [e0e1a9f]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [3f1fc67]
- Updated dependencies [2fe5a7a]
- Updated dependencies [d958118]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [717edc0]
- Updated dependencies [51aaffe]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [55bb048]
- Updated dependencies [4df6cf3]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
  - @dxos/react-ui@0.11.0
  - @dxos/util@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
