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

const SATELLITE_SIZE = 0.004;

const trailVertex = /* glsl */ `
  attribute float fade;
  varying float vFade;
  void main() {
    vFade = fade;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Ordered (Bayer) dithering: each pixel keeps or drops the trail against a fixed 4×4 threshold, so the fade reads as
// a thinning stipple rather than a smooth ramp.
const trailFragment = /* glsl */ `
  uniform vec3 color;
  varying float vFade;
  float bayer2(vec2 cell) {
    cell = floor(cell);
    return fract(dot(cell, vec2(0.5, cell.y * 0.75)));
  }
  float bayer4(vec2 cell) {
    return bayer2(0.5 * cell) * 0.25 + bayer2(cell);
  }
  void main() {
    if (vFade <= bayer4(gl_FragCoord.xy) + 0.03) {
      discard;
    }
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;
const TRAIL_POINTS = 32;
/** Arc each trail covers behind its satellite, in radians. */
const TRAIL_ARC = 0.55;

type Orbit = {
  phase: number;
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
    return {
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
export const createSatelliteLayer = (parent: THREE.Object3D): SatelliteLayer => {
  const orbits = createOrbits();
  /** Angle travelled along every orbit so far. */
  let travelled = 0;

  const sphere = new THREE.SphereGeometry(SATELLITE_SIZE, 10, 8);
  const sphereMaterial = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.6 });
  const bodies = new THREE.InstancedMesh(sphere, sphereMaterial, MAX_SATELLITES);
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // The instances move every frame, so bounds computed once would cull them wrongly.
  bodies.frustumCulled = false;
  parent.add(bodies);

  const segments = TRAIL_POINTS - 1;
  const positions = new Float32Array(MAX_SATELLITES * segments * 6);
  const fades = new Float32Array(MAX_SATELLITES * segments * 2);
  const trails = new THREE.BufferGeometry();
  trails.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  trails.setAttribute('fade', new THREE.BufferAttribute(fades, 1).setUsage(THREE.DynamicDrawUsage));
  const trailUniforms = { color: { value: new THREE.Color() } };
  const trailMaterial = new THREE.ShaderMaterial({
    uniforms: trailUniforms,
    vertexShader: trailVertex,
    fragmentShader: trailFragment,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(trails, trailMaterial);
  lines.frustumCulled = false;
  parent.add(lines);

  const color = new THREE.Color();
  const eclipsed = new THREE.Color();
  const point = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  return {
    update: (delta, { count: requested, color: tint, speed }, sun) => {
      travelled += delta * speed;
      const count = Math.max(0, Math.min(MAX_SATELLITES, Math.round(requested)));
      color.set(tint);
      trailUniforms.color.value.copy(color);
      eclipsed.copy(color).multiplyScalar(0.08);
      bodies.count = count;

      let vertex = 0;
      for (let index = 0; index < count; index++) {
        const orbit = orbits[index];
        const angle = orbit.phase + travelled;
        place(point, orbit, angle);
        bodies.setMatrixAt(index, matrix.makeTranslation(point));
        bodies.setColorAt(index, inShadow(point, sun) ? eclipsed : color);

        for (let step = 0; step < segments; step++) {
          for (const end of [step, step + 1]) {
            place(point, orbit, angle - (end / segments) * TRAIL_ARC).toArray(positions, vertex * 3);
            fades[vertex] = Math.pow(1 - end / segments, 1.4);
            vertex++;
          }
        }
      }

      bodies.instanceMatrix.needsUpdate = true;
      if (bodies.instanceColor) {
        bodies.instanceColor.needsUpdate = true;
      }
      trails.setDrawRange(0, vertex);
      trails.attributes.position.needsUpdate = true;
      trails.attributes.fade.needsUpdate = true;
    },

    dispose: () => {
      parent.remove(bodies, lines);
      sphere.dispose();
      sphereMaterial.dispose();
      trails.dispose();
      trailMaterial.dispose();
    },
  };
};
