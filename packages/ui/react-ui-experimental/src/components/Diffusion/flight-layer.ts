//
// Copyright 2026 DXOS.org
//

import * as THREE from 'three';

export type FlightOptions = {
  /** Flights shown, up to `MAX_FLIGHTS`. */
  count: number;
  color: string;
  /** Angular speed over the ground, in radians per second. */
  speed: number;
};

export type FlightLayer = {
  /** `sun` is the unit direction toward the sun in the parent's frame. */
  update(delta: number, options: FlightOptions, sun: THREE.Vector3): void;
  dispose(): void;
};

/** Flights the buffers are sized for. */
export const MAX_FLIGHTS = 120;

/** Cruising height above a unit globe: exaggerated from Earth's 11 km so flights clear the cloud deck. */
const CRUISE = 0.008;
/** Extra height at mid-route per radian of route, so long-haul arcs rise visibly above short hops. */
const ARC_RISE = 0.025;
/** Radius of the shell the distance fade measures across, about the highest a long-haul arc reaches. */
const FADE_RADIUS = 1.04;

const AIRCRAFT_SIZE = 0.0018;

/** Brightness left to a flight on the far edge of the visible shell, relative to the nearest one. */
const FAR_FADE = 0.2;

/**
 * Fades with distance from the camera across the part of the flight shell that can be seen: 1 at the nearest point,
 * `FAR_FADE` at the farthest point still clear of the globe. The parent frame's origin is the globe's centre.
 */
const distanceFade = /* glsl */ `
  float distanceFade(vec3 viewPosition) {
    float centre = length((modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
    float near = max(centre - ${FADE_RADIUS.toFixed(3)}, 0.0);
    float far = sqrt(max(centre * centre - 1.0, 0.0)) + ${Math.sqrt(FADE_RADIUS * FADE_RADIUS - 1).toFixed(3)};
    float depth = clamp((length(viewPosition) - near) / max(far - near, 1e-3), 0.0, 1.0);
    return mix(1.0, ${FAR_FADE.toFixed(2)}, depth);
  }
`;

/** Half the trail's width, in CSS pixels. */
const TRAIL_HALF_WIDTH = 0.7;

/**
 * Each trail segment is a quad facing the camera, widened in screen space past the line's edge by a pixel so the
 * fragment shader can ramp coverage across that pixel: an anti-aliased line, which GL lines cannot give.
 */
const trailVertex = /* glsl */ `
  uniform vec2 resolution;
  uniform float halfWidth;
  attribute vec3 other;
  attribute float side;
  attribute float towards;
  attribute float fade;
  varying float vFade;
  varying float vAcross;
  ${distanceFade}
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vec4 clip = projectionMatrix * viewPosition;
    vec4 otherClip = projectionMatrix * modelViewMatrix * vec4(other, 1.0);
    vec2 screen = clip.xy / clip.w * resolution;
    vec2 otherScreen = otherClip.xy / otherClip.w * resolution;
    vec2 direction = normalize((otherScreen - screen) * towards + vec2(1e-6, 0.0));
    vec2 normal = vec2(-direction.y, direction.x);
    clip.xy += normal * side * (halfWidth + 1.0) / resolution * clip.w;
    gl_Position = clip;
    vFade = fade * distanceFade(viewPosition.xyz);
    vAcross = side;
  }
`;

// Coverage falls off over the outer pixel; noise below one colour step keeps the dim tail from banding.
const trailFragment = /* glsl */ `
  uniform vec3 color;
  uniform float halfWidth;
  varying float vFade;
  varying float vAcross;
  void main() {
    float distance = abs(vAcross) * (halfWidth + 1.0);
    float coverage = clamp(halfWidth + 0.5 - distance, 0.0, 1.0);
    float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 shade = color * vFade * coverage * 0.85 + (noise - 0.5) / 255.0;
    gl_FragColor = vec4(max(shade, 0.0), 1.0);
    #include <colorspace_fragment>
  }
`;
const TRAIL_POINTS = 24;

const BEACON_COLOR = new THREE.Color('#c8261a');
/** Diameter of a beacon's glow, in CSS pixels. */
const BEACON_SIZE = 9;

// A soft disc whose brightness pulses slowly: the glow of a navigation light seen from afar, not a hard point.
const beaconVertex = /* glsl */ `
  uniform float size;
  uniform float lift;
  attribute float intensity;
  varying float vIntensity;
  ${distanceFade}
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vIntensity = intensity * distanceFade(viewPosition.xyz);
    // Drawn just in front of the aircraft, whose body would otherwise hide the glow's bright centre.
    viewPosition.xyz += normalize(-viewPosition.xyz) * lift;
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = size;
  }
`;

const beaconFragment = /* glsl */ `
  uniform vec3 color;
  varying float vIntensity;
  void main() {
    float radius = length(gl_PointCoord - 0.5) * 2.0;
    float glow = exp(-radius * radius * 5.0) * (1.0 - smoothstep(0.6, 1.0, radius)) * 0.45;
    gl_FragColor = vec4(color * glow * vIntensity, 1.0);
    #include <colorspace_fragment>
  }
`;
/** Ground each trail covers behind its aircraft, in radians: about 1500 km on Earth. */
const TRAIL_ARC = 0.24;

/** Major airports, as [code, latitude, longitude] in degrees. */
const AIRPORTS: [string, number, number][] = [
  ['LHR', 51.47, -0.45],
  ['CDG', 49.01, 2.55],
  ['FRA', 50.04, 8.56],
  ['AMS', 52.31, 4.76],
  ['MAD', 40.49, -3.57],
  ['IST', 41.26, 28.74],
  ['SVO', 55.97, 37.41],
  ['CAI', 30.12, 31.41],
  ['LOS', 6.58, 3.32],
  ['NBO', -1.32, 36.93],
  ['JNB', -26.14, 28.25],
  ['DXB', 25.25, 55.36],
  ['DOH', 25.27, 51.61],
  ['DEL', 28.56, 77.1],
  ['BOM', 19.09, 72.87],
  ['BKK', 13.69, 100.75],
  ['KUL', 2.74, 101.7],
  ['SIN', 1.36, 103.99],
  ['HKG', 22.31, 113.91],
  ['PEK', 40.08, 116.58],
  ['PVG', 31.14, 121.81],
  ['ICN', 37.46, 126.44],
  ['HND', 35.55, 139.78],
  ['SYD', -33.94, 151.18],
  ['MEL', -37.67, 144.84],
  ['AKL', -37.01, 174.79],
  ['HNL', 21.32, -157.92],
  ['SEA', 47.45, -122.31],
  ['SFO', 37.62, -122.38],
  ['LAX', 33.94, -118.41],
  ['ORD', 41.97, -87.91],
  ['ATL', 33.64, -84.43],
  ['YYZ', 43.68, -79.63],
  ['JFK', 40.64, -73.78],
  ['MIA', 25.79, -80.29],
  ['MEX', 19.44, -99.07],
  ['BOG', 4.7, -74.15],
  ['LIM', -12.02, -77.11],
  ['GRU', -23.43, -46.47],
  ['EZE', -34.82, -58.54],
];

/** Busy routes between those airports; aircraft fly them in either direction. */
const ROUTES: [string, string][] = [
  ['LHR', 'JFK'],
  ['LHR', 'DXB'],
  ['LHR', 'SIN'],
  ['LHR', 'HKG'],
  ['LHR', 'LAX'],
  ['LHR', 'ORD'],
  ['LHR', 'JNB'],
  ['LHR', 'DEL'],
  ['LHR', 'YYZ'],
  ['JFK', 'CDG'],
  ['JFK', 'LAX'],
  ['JFK', 'SFO'],
  ['JFK', 'MIA'],
  ['JFK', 'GRU'],
  ['JFK', 'FRA'],
  ['JFK', 'HND'],
  ['JFK', 'DXB'],
  ['JFK', 'AMS'],
  ['JFK', 'IST'],
  ['LAX', 'HND'],
  ['LAX', 'SYD'],
  ['LAX', 'HKG'],
  ['LAX', 'MEX'],
  ['LAX', 'HNL'],
  ['LAX', 'AKL'],
  ['SFO', 'ICN'],
  ['SFO', 'PVG'],
  ['SFO', 'HKG'],
  ['SEA', 'HND'],
  ['ORD', 'ATL'],
  ['ORD', 'SFO'],
  ['ATL', 'MIA'],
  ['ATL', 'CDG'],
  ['MIA', 'BOG'],
  ['MIA', 'EZE'],
  ['MEX', 'BOG'],
  ['MEX', 'MAD'],
  ['BOG', 'LIM'],
  ['LIM', 'GRU'],
  ['GRU', 'EZE'],
  ['GRU', 'MAD'],
  ['GRU', 'JNB'],
  ['CDG', 'DXB'],
  ['CDG', 'LOS'],
  ['CDG', 'CAI'],
  ['CDG', 'PEK'],
  ['FRA', 'SIN'],
  ['FRA', 'PVG'],
  ['FRA', 'SVO'],
  ['AMS', 'NBO'],
  ['IST', 'DXB'],
  ['IST', 'SVO'],
  ['SVO', 'PEK'],
  ['DXB', 'BOM'],
  ['DXB', 'DEL'],
  ['DXB', 'SIN'],
  ['DXB', 'SYD'],
  ['DXB', 'JNB'],
  ['DOH', 'NBO'],
  ['DOH', 'BKK'],
  ['DOH', 'LOS'],
  ['CAI', 'JNB'],
  ['NBO', 'JNB'],
  ['LOS', 'JNB'],
  ['DEL', 'SIN'],
  ['BOM', 'SIN'],
  ['SIN', 'SYD'],
  ['SIN', 'HKG'],
  ['KUL', 'SYD'],
  ['BKK', 'HKG'],
  ['BKK', 'SYD'],
  ['HKG', 'PEK'],
  ['HKG', 'HND'],
  ['PVG', 'HND'],
  ['ICN', 'HND'],
  ['PEK', 'ICN'],
  ['SYD', 'AKL'],
  ['MEL', 'AKL'],
  ['SYD', 'HND'],
  ['HNL', 'HND'],
];

/** Unit direction of a latitude and longitude, in the frame of three's SphereGeometry (and the globe's textures). */
/** Unit direction of a point at `latitude`, `longitude` (degrees) in the globe's own frame, matching its textures. */
export const globeDirection = (latitude: number, longitude: number) => {
  const lat = THREE.MathUtils.degToRad(latitude);
  // The textures put longitude -180° at u = 0, where the sphere's u runs east from -x.
  const lon = THREE.MathUtils.degToRad(longitude + 180);
  return new THREE.Vector3(-Math.cos(lon) * Math.cos(lat), Math.sin(lat), Math.sin(lon) * Math.cos(lat));
};

const airports = new Map(AIRPORTS.map(([code, latitude, longitude]) => [code, globeDirection(latitude, longitude)]));

type Leg = {
  from: string;
  to: string;
  origin: THREE.Vector3;
  destination: THREE.Vector3;
  /** Great-circle angle between the two, in radians. */
  span: number;
};

const createLeg = (from: string, to: string): Leg => {
  const origin = airports.get(from) ?? new THREE.Vector3(1, 0, 0);
  const destination = airports.get(to) ?? new THREE.Vector3(1, 0, 0);
  return { from, to, origin, destination, span: origin.angleTo(destination) };
};

type Flight = {
  leg: Leg;
  /** Share of the leg flown, from 0 at take-off to 1 on landing; past 1 the aircraft waits while its trail runs in. */
  progress: number;
  /** Anti-collision beacon's blink period and offset, in seconds. */
  beacon: { period: number; offset: number };
};

/** A seeded generator, so a given page shows the same traffic each time. */
const createRandom = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

/** A route out of `airport` chosen at random, flown away from it. */
const nextLeg = (airport: string, random: () => number): Leg => {
  const outbound = ROUTES.filter(([first, second]) => first === airport || second === airport);
  const [first, second] = outbound[Math.floor(random() * outbound.length)] ?? ROUTES[0];
  return first === airport ? createLeg(first, second) : createLeg(second, first);
};

const createFlights = (random: () => number): Flight[] =>
  Array.from({ length: MAX_FLIGHTS }, () => {
    const [first, second] = ROUTES[Math.floor(random() * ROUTES.length)];
    const leg = random() < 0.5 ? createLeg(first, second) : createLeg(second, first);
    const beacon = { period: 1.2 + random() * 0.6, offset: random() * 2 };
    return { leg, progress: random(), beacon };
  });

/** Where a flight is at `progress` along `leg`: on the great circle, climbing to its cruise and arc, then descending. */
const place = (target: THREE.Vector3, { origin, destination, span }: Leg, progress: number) => {
  const along = THREE.MathUtils.clamp(progress, 0, 1);
  const sine = Math.sin(span);
  const weightOrigin = sine > 1e-6 ? Math.sin((1 - along) * span) / sine : 1 - along;
  const weightDestination = sine > 1e-6 ? Math.sin(along * span) / sine : along;
  const lift = Math.sin(Math.PI * along);
  // Climb and descent take the first and last few percent; in between the aircraft holds its cruise plus the arc.
  const climb = Math.min(1, along / 0.04, (1 - along) / 0.04);
  const height = CRUISE * climb + ARC_RISE * span * lift;
  return target
    .copy(origin)
    .multiplyScalar(weightOrigin)
    .addScaledVector(destination, weightDestination)
    .normalize()
    .multiplyScalar(1 + height);
};

/** Whether `point` lies in the globe's cylindrical shadow, cast away from the sun. */
const inShadow = (point: THREE.Vector3, sun: THREE.Vector3) => {
  const along = point.dot(sun);
  return along < 0 && point.lengthSq() - along * along < 1;
};

/**
 * Aircraft flying great-circle routes between major airports, each a small sphere trailing a fading line of its path;
 * on landing each takes another route out of the airport it reached. The spheres take the scene's lights and go dark
 * on the night side. Add it to the globe's spinning frame, since the airports turn with the ground.
 */
export const createFlightLayer = (parent: THREE.Object3D, renderer: THREE.WebGLRenderer): FlightLayer => {
  const random = createRandom(42);
  const flights = createFlights(random);
  let clock = 0;

  const sphere = new THREE.SphereGeometry(AIRCRAFT_SIZE, 8, 6);
  const sphereMaterial = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.6 });
  // Darkened rather than made transparent, so the bodies keep drawing in the opaque pass.
  sphereMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `varying float vDistanceFade;\n${distanceFade}\nvoid main() {`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDistanceFade = distanceFade(mvPosition.xyz);');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vDistanceFade;\nvoid main() {')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= vDistanceFade;');
  };
  const bodies = new THREE.InstancedMesh(sphere, sphereMaterial, MAX_FLIGHTS);
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // The instances move every frame, so bounds computed once would cull them wrongly.
  bodies.frustumCulled = false;
  parent.add(bodies);

  const segments = TRAIL_POINTS - 1;
  const quads = MAX_FLIGHTS * segments;
  const positions = new Float32Array(quads * 4 * 3);
  const others = new Float32Array(quads * 4 * 3);
  const fades = new Float32Array(quads * 4);
  // Corners of every quad, in order: start left, start right, end left, end right.
  const sides = new Float32Array(quads * 4).map((_, corner) => (corner % 2 === 0 ? -1 : 1));
  const towards = new Float32Array(quads * 4).map((_, corner) => (corner % 4 < 2 ? 1 : -1));
  const indices = new Uint16Array(quads * 6);
  for (let quad = 0; quad < quads; quad++) {
    const base = quad * 4;
    indices.set([base, base + 1, base + 2, base + 2, base + 1, base + 3], quad * 6);
  }
  const trails = new THREE.BufferGeometry();
  trails.setIndex(new THREE.BufferAttribute(indices, 1));
  trails.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  trails.setAttribute('other', new THREE.BufferAttribute(others, 3).setUsage(THREE.DynamicDrawUsage));
  trails.setAttribute('fade', new THREE.BufferAttribute(fades, 1).setUsage(THREE.DynamicDrawUsage));
  trails.setAttribute('side', new THREE.BufferAttribute(sides, 1));
  trails.setAttribute('towards', new THREE.BufferAttribute(towards, 1));
  const trailUniforms = {
    color: { value: new THREE.Color() },
    resolution: { value: new THREE.Vector2(1, 1) },
    halfWidth: { value: TRAIL_HALF_WIDTH },
  };
  const trailMaterial = new THREE.ShaderMaterial({
    uniforms: trailUniforms,
    vertexShader: trailVertex,
    fragmentShader: trailFragment,
    // A quad's winding flips with the direction it is drawn on screen.
    side: THREE.DoubleSide,
    // Black adds nothing, so the trail fades into whatever lies behind it.
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const lines = new THREE.Mesh(trails, trailMaterial);
  lines.frustumCulled = false;
  parent.add(lines);

  const beaconPositions = new Float32Array(MAX_FLIGHTS * 3);
  const beaconIntensities = new Float32Array(MAX_FLIGHTS);
  const beaconGeometry = new THREE.BufferGeometry();
  beaconGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(beaconPositions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  beaconGeometry.setAttribute(
    'intensity',
    new THREE.BufferAttribute(beaconIntensities, 1).setUsage(THREE.DynamicDrawUsage),
  );
  const beaconUniforms = {
    color: { value: BEACON_COLOR },
    size: { value: BEACON_SIZE },
    lift: { value: AIRCRAFT_SIZE * 2 },
  };
  const beaconMaterial = new THREE.ShaderMaterial({
    uniforms: beaconUniforms,
    vertexShader: beaconVertex,
    fragmentShader: beaconFragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const beacons = new THREE.Points(beaconGeometry, beaconMaterial);
  beacons.frustumCulled = false;
  parent.add(beacons);

  const color = new THREE.Color();
  const eclipsed = new THREE.Color();
  const point = new THREE.Vector3();
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const writeCorner = (corner: number, at: THREE.Vector3, from: THREE.Vector3, fade: number) => {
    at.toArray(positions, corner * 3);
    from.toArray(others, corner * 3);
    fades[corner] = fade;
  };
  return {
    update: (delta, { count: requested, color: tint, speed }, sun) => {
      clock += delta;
      beaconUniforms.size.value = BEACON_SIZE * renderer.getPixelRatio();
      let beaconCount = 0;
      const count = Math.max(0, Math.min(MAX_FLIGHTS, Math.round(requested)));
      color.set(tint);
      trailUniforms.color.value.copy(color);
      // Half the drawing buffer, so clip-space offsets come out in device pixels.
      renderer.getDrawingBufferSize(trailUniforms.resolution.value).multiplyScalar(0.5);
      trailUniforms.halfWidth.value = TRAIL_HALF_WIDTH * renderer.getPixelRatio();
      eclipsed.copy(color).multiplyScalar(0.08);
      bodies.count = count;

      let quad = 0;
      for (let index = 0; index < count; index++) {
        const flight = flights[index];
        // Forward only: a clock run backwards (negative `timeScale`) must not fly aircraft back past take-off.
        flight.progress += (delta * Math.abs(speed)) / Math.max(flight.leg.span, 1e-3);
        // The trail's length as a share of the leg, so it covers the same ground on every route.
        let reach = TRAIL_ARC / Math.max(flight.leg.span, 1e-3);
        if (flight.progress >= 1 + reach) {
          flight.leg = nextLeg(flight.leg.to, random);
          flight.progress = 0;
          reach = TRAIL_ARC / Math.max(flight.leg.span, 1e-3);
        }
        const { leg, progress } = flight;
        // After landing the aircraft holds at the gate until the end of its trail has reached it.
        const head = Math.min(progress, 1);
        const tail = Math.max(progress - reach, 0);
        place(point, leg, head);
        bodies.setMatrixAt(index, matrix.makeTranslation(point));
        bodies.setColorAt(index, inShadow(point, sun) ? eclipsed : color);
        // Brief soft flash once a period, so the light reads as a blink rather than a steady glow.
        const cycle = ((clock + flight.beacon.offset) / flight.beacon.period) % 1;
        point.toArray(beaconPositions, beaconCount * 3);
        beaconIntensities[beaconCount] = Math.pow(Math.max(0, Math.sin(cycle * Math.PI * 2)), 3);
        beaconCount++;

        // The trail runs from the aircraft back to its tail, clipped to the airports at either end, and each point keeps
        // the fade of its distance behind the aircraft's flown position, so it dims as it shortens into the gate.
        const fadeAt = (at: number) => Math.pow(THREE.MathUtils.clamp(1 - (progress - at) / reach, 0, 1), 1.6);
        for (let step = 0; step < segments; step++) {
          const from = head - (step / segments) * (head - tail);
          const to = head - ((step + 1) / segments) * (head - tail);
          place(start, leg, from);
          place(end, leg, to);
          const startFade = fadeAt(from);
          const endFade = fadeAt(to);
          const corner = quad * 4;
          writeCorner(corner, start, end, startFade);
          writeCorner(corner + 1, start, end, startFade);
          writeCorner(corner + 2, end, start, endFade);
          writeCorner(corner + 3, end, start, endFade);
          quad++;
        }
      }

      bodies.instanceMatrix.needsUpdate = true;
      if (bodies.instanceColor) {
        bodies.instanceColor.needsUpdate = true;
      }
      trails.setDrawRange(0, quad * 6);
      beaconGeometry.setDrawRange(0, beaconCount);
      beaconGeometry.attributes.position.needsUpdate = true;
      beaconGeometry.attributes.intensity.needsUpdate = true;
      trails.attributes.position.needsUpdate = true;
      trails.attributes.other.needsUpdate = true;
      trails.attributes.fade.needsUpdate = true;
    },

    dispose: () => {
      parent.remove(bodies, lines, beacons);
      bodies.dispose();
      beaconGeometry.dispose();
      beaconMaterial.dispose();
      sphere.dispose();
      sphereMaterial.dispose();
      trails.dispose();
      trailMaterial.dispose();
    },
  };
};
