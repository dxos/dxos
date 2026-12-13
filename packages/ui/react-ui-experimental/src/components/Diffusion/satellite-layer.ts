//
// Copyright 2026 DXOS.org
//

import * as THREE from 'three';

export type SatelliteOptions = {
  /** Satellites shown, up to `MAX_SATELLITES`. */
  count: number;
  color: string;
  /** Angular speed along the orbit, in radians per second. */
  speed: number;
};

export type SatelliteLayer = {
  /** `sun` is the unit direction toward the sun in the parent's frame. */
  update(delta: number, options: SatelliteOptions, sun: THREE.Vector3): void;
  dispose(): void;
};

/** Satellites the buffers are sized for. */
export const MAX_SATELLITES = 120;

/** Orbit radius in globe radii: about 250 km up on Earth, so every satellite flies at the same height and speed. */
const ORBIT_RADIUS = 1.04;

const SATELLITE_SIZE = 0.002;

/** Brightness left to a satellite on the far edge of the visible shell, relative to the nearest one. */
const FAR_FADE = 0.2;

/**
 * Fades with distance from the camera across the part of the orbit shell that can be seen: 1 at the nearest point,
 * `FAR_FADE` at the farthest point still clear of the globe. The parent frame's origin is the globe's centre.
 */
const distanceFade = /* glsl */ `
  float distanceFade(vec3 viewPosition) {
    float centre = length((modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
    float near = max(centre - ${ORBIT_RADIUS.toFixed(3)}, 0.0);
    float far = sqrt(max(centre * centre - 1.0, 0.0)) + ${Math.sqrt(ORBIT_RADIUS * ORBIT_RADIUS - 1).toFixed(3)};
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
const TRAIL_POINTS = 32;

/** Share of satellites carrying a beacon. */
const BEACON_SHARE = 0.3;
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
    // Drawn just in front of the satellite, whose body would otherwise hide the glow's bright centre.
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
/** Arc each trail covers behind its satellite, in radians. */
const TRAIL_ARC = 0.55;

type Orbit = {
  phase: number;
  /** Blink period and offset in seconds, for satellites with a beacon. */
  beacon?: { period: number; offset: number };
  /** Unit vectors spanning the orbit's plane, in the frame of the globe's (unspun) axis. */
  major: THREE.Vector3;
  minor: THREE.Vector3;
};

/** A seeded generator, so a given page shows the same constellation each time. */
const createRandom = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const createOrbits = (): Orbit[] => {
  const random = createRandom(42);
  return Array.from({ length: MAX_SATELLITES }, () => {
    // Most constellations sit near 53° or near-polar (sun-synchronous) inclinations.
    const inclination = random() < 0.6 ? 0.93 + (random() - 0.5) * 0.2 : 1.7 + (random() - 0.5) * 0.1;
    const node = random() * Math.PI * 2;
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(inclination, node, 0, 'YXZ'));
    const beacon = random() < BEACON_SHARE ? { period: 4 + random() * 3, offset: random() * 7 } : undefined;
    return {
      beacon,
      phase: random() * Math.PI * 2,
      major: new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
      minor: new THREE.Vector3(0, 0, -1).applyQuaternion(rotation),
    };
  });
};

const place = (target: THREE.Vector3, { major, minor }: Orbit, angle: number) =>
  target
    .copy(major)
    .multiplyScalar(Math.cos(angle) * ORBIT_RADIUS)
    .addScaledVector(minor, Math.sin(angle) * ORBIT_RADIUS);

/** Whether `point` lies in the globe's cylindrical shadow, cast away from the sun. */
const inShadow = (point: THREE.Vector3, sun: THREE.Vector3) => {
  const along = point.dot(sun);
  return along < 0 && point.lengthSq() - along * along < 1;
};

/**
 * Satellites on circular low orbits around a unit globe, each a small sphere trailing a fading arc of its path.
 * The spheres take the scene's lights, and go dark while they cross the globe's shadow.
 * Add it to the globe's tilted (not spinning) frame, since orbits keep their planes while the globe turns beneath.
 */
export const createSatelliteLayer = (parent: THREE.Object3D, renderer: THREE.WebGLRenderer): SatelliteLayer => {
  const orbits = createOrbits();
  /** Angle travelled along every orbit so far. */
  let travelled = 0;
  let clock = 0;

  const sphere = new THREE.SphereGeometry(SATELLITE_SIZE, 10, 8);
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
  const bodies = new THREE.InstancedMesh(sphere, sphereMaterial, MAX_SATELLITES);
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // The instances move every frame, so bounds computed once would cull them wrongly.
  bodies.frustumCulled = false;
  parent.add(bodies);

  const segments = TRAIL_POINTS - 1;
  const quads = MAX_SATELLITES * segments;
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

  const beaconPositions = new Float32Array(MAX_SATELLITES * 3);
  const beaconIntensities = new Float32Array(MAX_SATELLITES);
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
    lift: { value: SATELLITE_SIZE * 2 },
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
      travelled += delta * speed;
      clock += delta;
      beaconUniforms.size.value = BEACON_SIZE * renderer.getPixelRatio();
      let beaconCount = 0;
      const count = Math.max(0, Math.min(MAX_SATELLITES, Math.round(requested)));
      color.set(tint);
      trailUniforms.color.value.copy(color);
      // Half the drawing buffer, so clip-space offsets come out in device pixels.
      renderer.getDrawingBufferSize(trailUniforms.resolution.value).multiplyScalar(0.5);
      trailUniforms.halfWidth.value = TRAIL_HALF_WIDTH * renderer.getPixelRatio();
      eclipsed.copy(color).multiplyScalar(0.08);
      bodies.count = count;

      let quad = 0;
      for (let index = 0; index < count; index++) {
        const orbit = orbits[index];
        const angle = orbit.phase + travelled;
        place(point, orbit, angle);
        bodies.setMatrixAt(index, matrix.makeTranslation(point));
        bodies.setColorAt(index, inShadow(point, sun) ? eclipsed : color);
        if (orbit.beacon) {
          // Brief soft flash once a period, so the light reads as a blink rather than a steady glow.
          const cycle = ((clock + orbit.beacon.offset) / orbit.beacon.period) % 1;
          point.toArray(beaconPositions, beaconCount * 3);
          beaconIntensities[beaconCount] = Math.pow(Math.max(0, Math.sin(cycle * Math.PI * 2)), 3);
          beaconCount++;
        }

        for (let step = 0; step < segments; step++) {
          place(start, orbit, angle - (step / segments) * TRAIL_ARC);
          place(end, orbit, angle - ((step + 1) / segments) * TRAIL_ARC);
          const startFade = Math.pow(1 - step / segments, 1.6);
          const endFade = Math.pow(1 - (step + 1) / segments, 1.6);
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
