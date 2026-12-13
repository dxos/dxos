//
// Copyright 2026 DXOS.org
//

import * as THREE from 'three';

export type SatelliteOptions = {
  /** Satellites shown, up to `MAX_SATELLITES`. */
  count: number;
  color: string;
};

export type SatelliteLayer = {
  update(delta: number, options: SatelliteOptions): void;
  dispose(): void;
};

/** Satellites the buffers are sized for. */
export const MAX_SATELLITES = 120;

/** Orbit radii in globe radii: about 380–1,300 km up on Earth, so the orbits read clearly as low. */
const MIN_RADIUS = 1.06;
const MAX_RADIUS = 1.2;

/** Angular speed at the lowest orbit, in radians per second; higher orbits are slower, by Kepler's third law. */
const BASE_SPEED = 0.35;

const SATELLITE_SIZE = 0.009;
const TRAIL_POINTS = 32;
/** Arc each trail covers behind its satellite, in radians. */
const TRAIL_ARC = 0.55;

type Orbit = {
  radius: number;
  speed: number;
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
    const radius = MIN_RADIUS + random() * (MAX_RADIUS - MIN_RADIUS);
    return {
      radius,
      speed: BASE_SPEED * Math.pow(MIN_RADIUS / radius, 1.5),
      phase: random() * Math.PI * 2,
      major: new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
      minor: new THREE.Vector3(0, 0, -1).applyQuaternion(rotation),
    };
  });
};

const place = (target: THREE.Vector3, { radius, major, minor }: Orbit, angle: number) =>
  target
    .copy(major)
    .multiplyScalar(Math.cos(angle) * radius)
    .addScaledVector(minor, Math.sin(angle) * radius);

/**
 * Satellites on circular low orbits around a unit globe, each a small sphere trailing a fading arc of its path.
 * Add it to the globe's tilted (not spinning) frame, since orbits keep their planes while the globe turns beneath.
 */
export const createSatelliteLayer = (parent: THREE.Object3D): SatelliteLayer => {
  const orbits = createOrbits();
  let time = 0;

  const sphere = new THREE.SphereGeometry(SATELLITE_SIZE, 10, 8);
  const sphereMaterial = new THREE.MeshBasicMaterial();
  const bodies = new THREE.InstancedMesh(sphere, sphereMaterial, MAX_SATELLITES);
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // The instances move every frame, so bounds computed once would cull them wrongly.
  bodies.frustumCulled = false;
  parent.add(bodies);

  const segments = TRAIL_POINTS - 1;
  const positions = new Float32Array(MAX_SATELLITES * segments * 6);
  const colors = new Float32Array(MAX_SATELLITES * segments * 6);
  const trails = new THREE.BufferGeometry();
  trails.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  trails.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  const trailMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(trails, trailMaterial);
  lines.frustumCulled = false;
  parent.add(lines);

  const color = new THREE.Color();
  const point = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  return {
    update: (delta, { count: requested, color: tint }) => {
      time += delta;
      const count = Math.max(0, Math.min(MAX_SATELLITES, Math.round(requested)));
      color.set(tint);
      sphereMaterial.color.copy(color);
      bodies.count = count;

      let vertex = 0;
      for (let index = 0; index < count; index++) {
        const orbit = orbits[index];
        const angle = orbit.phase + time * orbit.speed;
        bodies.setMatrixAt(index, matrix.makeTranslation(place(point, orbit, angle)));

        for (let step = 0; step < segments; step++) {
          for (const end of [step, step + 1]) {
            place(point, orbit, angle - (end / segments) * TRAIL_ARC).toArray(positions, vertex * 3);
            // Fades from the satellite's colour to nothing (black adds nothing under additive blending).
            const fade = Math.pow(1 - end / segments, 1.6) * 0.8;
            colors[vertex * 3] = color.r * fade;
            colors[vertex * 3 + 1] = color.g * fade;
            colors[vertex * 3 + 2] = color.b * fade;
            vertex++;
          }
        }
      }

      bodies.instanceMatrix.needsUpdate = true;
      trails.setDrawRange(0, vertex);
      trails.attributes.position.needsUpdate = true;
      trails.attributes.color.needsUpdate = true;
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
