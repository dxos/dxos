//
// Copyright 2026 DXOS.org
//

import * as THREE from 'three';

import { type SceneContext } from '../../three/index.ts';

export type DiffusionOptions = {
  /** Gray-Scott feed rate: how fast the substrate (u) is replenished. */
  feed: number;
  /** Gray-Scott kill rate: how fast the catalyst (v) decays. */
  kill: number;
  /** Simulation steps run per frame. */
  steps: number;
  /** Spin of the globe, in radians per second. */
  rotation: number;
  /** Height of the relief the pattern raises on the surface. */
  relief: number;
  /** Colour where the catalyst is absent. */
  base: string;
  /** Colour where the catalyst has grown. */
  pattern: string;
  /** Colour of the atmosphere's rim. */
  glow: string;
};

export type DiffusionScene = {
  update(delta: number, options: DiffusionOptions): void;
  /** Drops catalyst where the ray through `pointer` (normalized device coordinates) meets the globe. */
  paint(pointer: THREE.Vector2): void;
  /** Stops painting until the next `paint`. */
  release(): void;
  /** Clears the surface and scatters fresh seeds. */
  reset(): void;
  dispose(): void;
};

/** Diffusion rates in texel units, after Karl Sims' Gray-Scott parameters (Du = 2 Dv). */
const DIFFUSION_U = 0.2097;
const DIFFUSION_V = 0.105;

/** Explicit Euler time step, small enough to stay stable under the polar correction below. */
const TIME_STEP = 0.5;

/**
 * Cap on the longitudinal Laplacian weight 1 / cos²(latitude); stability needs Du·dt·(2w + 2) ≤ 1,
 * so the correction is exact up to about 58° and stretches the pattern only near the poles.
 */
const MAX_POLAR_WEIGHT = 3.5;

const SEEDS = 32;
const SEED_RADIUS = 0.04;
const BRUSH_RADIUS = 0.035;
const AXIAL_TILT = 0.41;

const directionGlsl = /* glsl */ `
  const float PI = 3.141592653589793;
  // Matches three's SphereGeometry: u runs east from -x, v runs south-to-north.
  vec3 toDirection(vec2 uv) {
    float lon = uv.x * 2.0 * PI;
    float lat = (uv.y - 0.5) * PI;
    return vec3(-cos(lon) * cos(lat), sin(lat), sin(lon) * cos(lat));
  }
`;

const quadVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const simFragment = /* glsl */ `
  uniform sampler2D state;
  uniform vec2 texel;
  uniform float feed;
  uniform float kill;
  uniform vec4 brush;
  varying vec2 vUv;
  ${directionGlsl}

  void main() {
    vec2 center = texture2D(state, vUv).xy;
    vec2 west = texture2D(state, vUv - vec2(texel.x, 0.0)).xy;
    vec2 east = texture2D(state, vUv + vec2(texel.x, 0.0)).xy;
    vec2 south = texture2D(state, vUv - vec2(0.0, texel.y)).xy;
    vec2 north = texture2D(state, vUv + vec2(0.0, texel.y)).xy;

    // Texels shrink east-west toward the poles, so the longitudinal term is scaled up to keep spots round.
    float latitude = cos((vUv.y - 0.5) * PI);
    float weight = min(1.0 / max(latitude * latitude, 1e-4), ${MAX_POLAR_WEIGHT.toFixed(2)});
    vec2 laplacian = weight * (west + east - 2.0 * center) + (south + north - 2.0 * center);

    float u = center.x;
    float v = center.y;
    float reaction = u * v * v;
    u += ${TIME_STEP.toFixed(2)} * (${DIFFUSION_U} * laplacian.x - reaction + feed * (1.0 - u));
    v += ${TIME_STEP.toFixed(2)} * (${DIFFUSION_V} * laplacian.y + reaction - (feed + kill) * v);

    if (brush.w > 0.0 && dot(toDirection(vUv), brush.xyz) > cos(brush.w)) {
      u = 0.5;
      v = 0.25;
    }

    gl_FragColor = vec4(clamp(u, 0.0, 1.0), clamp(v, 0.0, 1.0), 0.0, 1.0);
  }
`;

const globeVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vUp;
  varying vec3 vEast;
  varying vec3 vNorth;
  varying vec3 vViewPosition;
  void main() {
    vUv = uv;
    // The sphere's local east/north frame, in view space, along which the pattern's slope tilts the normal.
    vec3 up = normalize(position);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), up) + vec3(1e-5, 0.0, 0.0));
    vUp = normalMatrix * up;
    vEast = normalMatrix * east;
    vNorth = normalMatrix * cross(up, east);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const globeFragment = /* glsl */ `
  uniform sampler2D state;
  uniform vec2 texel;
  uniform float relief;
  uniform vec3 baseColor;
  uniform vec3 patternColor;
  varying vec2 vUv;
  varying vec3 vUp;
  varying vec3 vEast;
  varying vec3 vNorth;
  varying vec3 vViewPosition;

  float height(vec2 uv) {
    return smoothstep(0.08, 0.32, texture2D(state, uv).y);
  }

  void main() {
    float h = height(vUv);
    float slopeEast = height(vUv + vec2(texel.x, 0.0)) - height(vUv - vec2(texel.x, 0.0));
    float slopeNorth = height(vUv + vec2(0.0, texel.y)) - height(vUv - vec2(0.0, texel.y));

    vec3 normal = normalize(normalize(vUp) - relief * (slopeEast * normalize(vEast) + slopeNorth * normalize(vNorth)));

    vec3 light = normalize(vec3(-0.6, 0.45, 0.75));
    vec3 viewDirection = normalize(-vViewPosition);
    float diffuse = max(dot(normal, light), 0.0);
    float specular = pow(max(dot(reflect(-light, normal), viewDirection), 0.0), 40.0) * (1.0 - h) * 0.5;

    vec3 albedo = mix(baseColor, patternColor, h);
    vec3 color = albedo * (0.08 + 0.95 * diffuse) + specular;
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const atmosphereVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const atmosphereFragment = /* glsl */ `
  uniform vec3 glowColor;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    float facing = dot(normalize(vNormal), normalize(-vViewPosition));
    float rim = pow(clamp(1.0 + facing, 0.0, 1.0), 3.0);
    gl_FragColor = vec4(glowColor * rim, rim);
    #include <colorspace_fragment>
  }
`;

/** Initial state: substrate everywhere, with catalyst in round seeds scattered evenly over the sphere. */
const createSeed = (width: number, height: number): THREE.DataTexture => {
  const centers = Array.from({ length: SEEDS }, () => {
    const z = Math.random() * 2 - 1;
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(1 - z * z);
    return new THREE.Vector3(radius * Math.cos(angle), z, radius * Math.sin(angle));
  });
  const threshold = Math.cos(SEED_RADIUS * Math.PI);
  const data = new Float32Array(width * height * 4);
  const direction = new THREE.Vector3();
  for (let row = 0; row < height; row++) {
    const lat = ((row + 0.5) / height - 0.5) * Math.PI;
    for (let column = 0; column < width; column++) {
      const lon = ((column + 0.5) / width) * Math.PI * 2;
      direction.set(-Math.cos(lon) * Math.cos(lat), Math.sin(lat), Math.sin(lon) * Math.cos(lat));
      const seeded = centers.some((center) => center.dot(direction) > threshold);
      const index = (row * width + column) * 4;
      data[index] = seeded ? 0.5 : 1;
      data[index + 1] = seeded ? 0.25 + Math.random() * 0.05 : 0;
      data[index + 3] = 1;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
};

/**
 * A globe whose surface is a Gray-Scott reaction-diffusion simulation: two chemicals diffuse at different rates
 * over an equirectangular texture (ping-ponged on the GPU), and the catalyst's concentration is lit as a relief.
 * `size` is the texture's height in texels; its width is twice that, so texels are square at the equator.
 */
export const createDiffusionScene = ({ scene, camera, renderer }: SceneContext, size: number): DiffusionScene => {
  const width = size * 2;
  const height = size;
  // Float targets are always renderable in WebGL2, but filtering them linearly needs an extension.
  const filter = renderer.extensions.has('OES_texture_float_linear') ? THREE.LinearFilter : THREE.NearestFilter;
  const createTarget = () => {
    const target = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.FloatType,
      format: THREE.RGBAFormat,
      minFilter: filter,
      magFilter: filter,
      depthBuffer: false,
    });
    target.texture.wrapS = THREE.RepeatWrapping;
    target.texture.wrapT = THREE.ClampToEdgeWrapping;
    return target;
  };
  let read = createTarget();
  let write = createTarget();
  let seed = createSeed(width, height);

  const texel = new THREE.Vector2(1 / width, 1 / height);
  const simUniforms = {
    state: { value: seed as THREE.Texture },
    texel: { value: texel },
    feed: { value: 0 },
    kill: { value: 0 },
    brush: { value: new THREE.Vector4() },
  };
  const simMaterial = new THREE.ShaderMaterial({
    uniforms: simUniforms,
    vertexShader: quadVertex,
    fragmentShader: simFragment,
  });
  const quad = new THREE.PlaneGeometry(2, 2);
  const simScene = new THREE.Scene();
  simScene.add(new THREE.Mesh(quad, simMaterial));
  const simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const tilt = new THREE.Group();
  tilt.rotation.z = AXIAL_TILT;
  scene.add(tilt);
  const spin = new THREE.Group();
  tilt.add(spin);

  const globeUniforms = {
    state: { value: read.texture as THREE.Texture },
    texel: { value: texel },
    relief: { value: 0 },
    baseColor: { value: new THREE.Color() },
    patternColor: { value: new THREE.Color() },
  };
  const globeGeometry = new THREE.SphereGeometry(1, 192, 96);
  const globeMaterial = new THREE.ShaderMaterial({
    uniforms: globeUniforms,
    vertexShader: globeVertex,
    fragmentShader: globeFragment,
  });
  const globe = new THREE.Mesh(globeGeometry, globeMaterial);
  spin.add(globe);

  const atmosphereUniforms = { glowColor: { value: new THREE.Color() } };
  const atmosphereGeometry = new THREE.SphereGeometry(1.12, 96, 48);
  const atmosphereMaterial = new THREE.ShaderMaterial({
    uniforms: atmosphereUniforms,
    vertexShader: atmosphereVertex,
    fragmentShader: atmosphereFragment,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  scene.add(new THREE.Mesh(atmosphereGeometry, atmosphereMaterial));

  const raycaster = new THREE.Raycaster();
  const brush = simUniforms.brush.value;

  return {
    update: (delta, { feed, kill, steps, rotation, relief, base, pattern, glow }) => {
      spin.rotation.y += delta * rotation;
      simUniforms.feed.value = feed;
      simUniforms.kill.value = kill;
      for (let step = 0; step < Math.round(steps); step++) {
        renderer.setRenderTarget(write);
        renderer.render(simScene, simCamera);
        [read, write] = [write, read];
        simUniforms.state.value = read.texture;
      }
      renderer.setRenderTarget(null);

      globeUniforms.state.value = read.texture;
      globeUniforms.relief.value = relief;
      globeUniforms.baseColor.value.set(base);
      globeUniforms.patternColor.value.set(pattern);
      atmosphereUniforms.glowColor.value.set(glow);
    },

    paint: (pointer) => {
      raycaster.setFromCamera(pointer, camera);
      const [hit] = raycaster.intersectObject(globe);
      if (!hit) {
        brush.w = 0;
        return;
      }
      const local = globe.worldToLocal(hit.point.clone()).normalize();
      brush.set(local.x, local.y, local.z, BRUSH_RADIUS);
    },

    release: () => {
      brush.w = 0;
    },

    reset: () => {
      seed.dispose();
      seed = createSeed(width, height);
      simUniforms.state.value = seed;
    },

    dispose: () => {
      scene.remove(tilt);
      read.dispose();
      write.dispose();
      seed.dispose();
      quad.dispose();
      simMaterial.dispose();
      globeGeometry.dispose();
      globeMaterial.dispose();
      atmosphereGeometry.dispose();
      atmosphereMaterial.dispose();
    },
  };
};
