//
// Copyright 2026 DXOS.org
//

import * as THREE from 'three';

/** Height of the cloud deck above a unit globe: about 10 km on Earth, exaggerated so it reads from orbit. */
const CLOUD_HEIGHT = 0.006;
/** Drift of the cloud field against the ground, in radians per second. */
const CLOUD_DRIFT = 0.001;
/** How fast the cloud field reshapes itself, in noise units per second. */
const CLOUD_EVOLUTION = 0.003;
const CLOUD_OCTAVES = 5;
/** Darkening of the ground under full cloud at full opacity. */
const CLOUD_SHADOW = 0.7;

export type CloudUniforms = {
  cloudCover: THREE.IUniform<number>;
  cloudOpacity: THREE.IUniform<number>;
  cloudTime: THREE.IUniform<number>;
  cloudDrift: THREE.IUniform<number>;
  /** Unit direction toward the sun in the globe's own (spinning) frame. */
  cloudSun: THREE.IUniform<THREE.Vector3>;
};

/**
 * Cloud density over the globe, shared by the cloud deck and the globe's shadow lookup so both see the same field.
 * Directions are in the globe's own frame; `footprint` is radians per pixel, so octaves too fine to show are dropped.
 */
export const cloudGlsl = /* glsl */ `
  uniform float cloudCover;
  uniform float cloudOpacity;
  uniform float cloudTime;
  uniform float cloudDrift;
  uniform vec3 cloudSun;

  float cloudHash(vec3 point) {
    point = fract(point * 0.3183099 + 0.1);
    point *= 17.0;
    return fract(point.x * point.y * point.z * (point.x + point.y + point.z));
  }

  float cloudNoise(vec3 point) {
    vec3 cell = floor(point);
    vec3 offset = fract(point);
    offset = offset * offset * (3.0 - 2.0 * offset);
    return mix(
      mix(mix(cloudHash(cell), cloudHash(cell + vec3(1, 0, 0)), offset.x),
          mix(cloudHash(cell + vec3(0, 1, 0)), cloudHash(cell + vec3(1, 1, 0)), offset.x), offset.y),
      mix(mix(cloudHash(cell + vec3(0, 0, 1)), cloudHash(cell + vec3(1, 0, 1)), offset.x),
          mix(cloudHash(cell + vec3(0, 1, 1)), cloudHash(cell + vec3(1, 1, 1)), offset.x), offset.y),
      offset.z);
  }

  float cloudFractal(vec3 point, float frequency, float footprint, int octaves) {
    float sum = 0.0;
    float amplitude = 0.5;
    float total = 0.0;
    for (int octave = 0; octave < ${CLOUD_OCTAVES}; octave++) {
      if (octave >= octaves) {
        break;
      }
      float fade = smoothstep(1.5, 4.0, 1.0 / (frequency * footprint));
      sum += amplitude * fade * (cloudNoise(point * frequency + float(octave) * 7.13) - 0.5);
      total += amplitude;
      frequency *= 2.02;
      amplitude *= 0.42;
    }
    return 0.5 + sum / total;
  }

  float cloudDensity(vec3 direction, float footprint) {
    float turn = cloudDrift;
    vec3 drifted = vec3(cos(turn) * direction.x + sin(turn) * direction.z, direction.y,
      -sin(turn) * direction.x + cos(turn) * direction.z);
    // Squashed north-south, so weather stretches along the parallels as the prevailing winds draw it out.
    vec3 stretched = drifted * vec3(1.0, 1.7, 1.0);
    vec3 swirl = vec3(
      cloudFractal(stretched + vec3(0.0, cloudTime, 0.0), 1.6, footprint, 3),
      cloudFractal(stretched + vec3(5.2, 1.3 - cloudTime, 2.8), 1.6, footprint, 3),
      cloudFractal(stretched + vec3(1.7, 9.2, cloudTime), 1.6, footprint, 3)) - 0.5;
    float field = cloudFractal(stretched + swirl * 0.9 + cloudTime * 0.4, 4.0, footprint, ${CLOUD_OCTAVES});
    // Wet equator and storm tracks, dry subtropics: the bands of the general circulation.
    float latitude = abs(asin(clamp(drifted.y, -1.0, 1.0)));
    float band = 0.07 * exp(-pow(latitude / 0.14, 2.0)) - 0.09 * exp(-pow((latitude - 0.45) / 0.14, 2.0))
      + 0.06 * exp(-pow((latitude - 0.95) / 0.22, 2.0));
    // A wide ramp, so cloud thins out gradually into haze rather than ending at a crisp edge.
    float threshold = mix(0.6, 0.18, cloudCover);
    return smoothstep(threshold, threshold + 0.42, field + band);
  }

  /** Light reaching the ground at \`up\` (globe frame) through the cloud deck. */
  float cloudShade(vec3 up, float footprint) {
    if (cloudCover <= 0.0 || cloudOpacity <= 0.0) {
      return 1.0;
    }
    float height = dot(up, cloudSun);
    if (height < -0.05) {
      return 1.0;
    }
    vec3 toward = normalize(up + cloudSun * ${CLOUD_HEIGHT.toFixed(4)} / max(height, 0.15));
    return 1.0 - ${CLOUD_SHADOW.toFixed(2)} * cloudOpacity * cloudDensity(toward, footprint);
  }
`;

const cloudVertex = /* glsl */ `
  varying vec3 vObjectUp;
  varying vec3 vUp;
  void main() {
    vObjectUp = normalize(position);
    vUp = normalMatrix * vObjectUp;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const cloudFragment = /* glsl */ `
  uniform vec3 lightDirection;
  varying vec3 vObjectUp;
  varying vec3 vUp;
  ${cloudGlsl}
  void main() {
    float footprint = max(length(fwidth(vObjectUp)), 1e-7);
    float density = cloudDensity(normalize(vObjectUp), footprint);
    if (density < 0.003) {
      discard;
    }
    // Clouds scatter light past the terminator, so their day side ends more softly than the ground's.
    float sunlight = smoothstep(-0.12, 0.35, dot(normalize(vUp), normalize(lightDirection)));
    float thickness = mix(1.0, 0.8, density * density);
    gl_FragColor = vec4(vec3(0.02 + 0.98 * sunlight) * thickness, density * cloudOpacity);
    #include <colorspace_fragment>
  }
`;

export type CloudLayer = {
  /** Shared with any material that includes `cloudGlsl`. */
  uniforms: CloudUniforms;
  /** `cover` runs from 0 (clear sky; the deck is hidden) to 1 (overcast); `opacity` from 0 (invisible) to 1. */
  update(delta: number, cover: number, opacity: number, sunInGlobe: THREE.Vector3): void;
  dispose(): void;
};

/**
 * A deck of procedural clouds just above the globe, drifting and reshaping slowly; the globe darkens under it.
 * Add it to the globe's spinning frame; `lightDirection` is the view-space sun the globe is lit by, shared by reference.
 */
export const createCloudLayer = (parent: THREE.Object3D, lightDirection: THREE.Vector3): CloudLayer => {
  const uniforms: CloudUniforms = {
    cloudCover: { value: 0 },
    cloudOpacity: { value: 1 },
    cloudTime: { value: 0 },
    cloudDrift: { value: 0 },
    cloudSun: { value: new THREE.Vector3(0, 1, 0) },
  };
  const geometry = new THREE.SphereGeometry(1 + CLOUD_HEIGHT, 160, 80);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, lightDirection: { value: lightDirection } },
    vertexShader: cloudVertex,
    fragmentShader: cloudFragment,
    transparent: true,
    depthWrite: false,
  });
  const deck = new THREE.Mesh(geometry, material);
  // First among the transparent layers, so satellite trails and the atmosphere draw over the deck rather than under it.
  deck.renderOrder = -1;
  parent.add(deck);

  return {
    uniforms,
    update: (delta, cover, opacity, sunInGlobe) => {
      uniforms.cloudCover.value = cover;
      uniforms.cloudOpacity.value = opacity;
      uniforms.cloudTime.value += delta * CLOUD_EVOLUTION;
      uniforms.cloudDrift.value += delta * CLOUD_DRIFT;
      uniforms.cloudSun.value.copy(sunInGlobe);
      deck.visible = cover > 0 && opacity > 0;
    },
    dispose: () => {
      parent.remove(deck);
      geometry.dispose();
      material.dispose();
    },
  };
};
