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
const CLOUD_OCTAVES = 6;

/** Centres of the cyclones the field winds around, as [latitude, longitude] in radians. */
const VORTICES: [number, number][] = [
  [0.82, 0.4],
  [0.95, 2.3],
  [0.75, 4.1],
  [-0.85, 1.2],
  [-0.9, 3.4],
  [-0.78, 5.3],
];

const vortexGlsl = VORTICES.map(([latitude, longitude]) => {
  const x = -Math.cos(longitude) * Math.cos(latitude);
  const y = Math.sin(latitude);
  const z = Math.sin(longitude) * Math.cos(latitude);
  return `vec3(${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})`;
}).join(', ');
/** Darkening of the ground under full cloud at full opacity. */
const CLOUD_SHADOW = 0.7;

export type CloudUniforms = {
  cloudCover: THREE.IUniform<number>;
  cloudOpacity: THREE.IUniform<number>;
  cloudTime: THREE.IUniform<number>;
  cloudDrift: THREE.IUniform<number>;
  /** Unit direction toward the sun in the globe's own (spinning) frame. */
  cloudSun: THREE.IUniform<THREE.Vector3>;
  /** Equirectangular cloud image (brighter is cloudier), used in place of the procedural field when `cloudMapped` is 1. */
  cloudMap: THREE.IUniform<THREE.Texture>;
  cloudMapped: THREE.IUniform<number>;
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
  uniform sampler2D cloudMap;
  uniform float cloudMapped;
  const vec3 cloudVortices[${VORTICES.length}] = vec3[](${vortexGlsl});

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

  float cloudFractal(vec3 point, float frequency, float footprint, int octaves, float billow) {
    float sum = 0.0;
    float amplitude = 0.5;
    float total = 0.0;
    for (int octave = 0; octave < ${CLOUD_OCTAVES}; octave++) {
      if (octave >= octaves) {
        break;
      }
      float fade = smoothstep(1.5, 4.0, 1.0 / (frequency * footprint));
      float value = cloudNoise(point * frequency + float(octave) * 7.13);
      // Folded noise rounds into puffs, the cauliflower texture of cumulus seen from above.
      value = mix(value, 1.0 - abs(2.0 * value - 1.0), billow);
      sum += amplitude * fade * (value - 0.5);
      total += amplitude;
      frequency *= 2.03;
      amplitude *= 0.5;
    }
    return 0.5 + sum / total;
  }

  /** Turns \`point\` about \`axis\` by \`angle\` (Rodrigues). */
  vec3 cloudTurn(vec3 point, vec3 axis, float angle) {
    return point * cos(angle) + cross(axis, point) * sin(angle) + axis * dot(axis, point) * (1.0 - cos(angle));
  }

  /** Cloud from the image: its weather is real, and cumulus noise below its resolution breaks up the blur up close. */
  float cloudMapDensity(vec3 drifted, float footprint) {
    vec3 point = drifted * vec3(1.0, 1.6, 1.0);
    // A slow, slight warp keeps the snapshot alive without moving its weather systems away from where they formed.
    vec3 warp = vec3(
      cloudFractal(point + vec3(0.0, cloudTime, 0.0), 3.0, footprint, 2, 0.0),
      cloudFractal(point + vec3(5.2, -cloudTime, 2.8), 3.0, footprint, 2, 0.0),
      cloudFractal(point + vec3(1.7, 9.2, cloudTime), 3.0, footprint, 2, 0.0)) - 0.5;
    vec3 warped = normalize(drifted + warp * 0.012);
    vec2 uv = vec2(fract(atan(warped.z, -warped.x) / 6.283185307), asin(clamp(warped.y, -1.0, 1.0)) / 3.141592654 + 0.5);
    // Mip level from the pixel's footprint, since derivatives are unreliable in the branches that call this.
    float level = log2(max(footprint * float(textureSize(cloudMap, 0).x) / 6.283185307, 1.0));
    float image = textureLod(cloudMap, uv, level).r;
    float cells = cloudFractal(point + 3.1, 80.0, footprint, ${CLOUD_OCTAVES}, 0.65);
    float field = image + (cells - 0.5) * 0.35 * smoothstep(0.05, 0.4, image);
    // At half cover the image shows as photographed; less cover clears thin cloud first, more thickens it.
    float threshold = mix(0.45, -0.25, cloudCover);
    return smoothstep(threshold, threshold + 0.6, field);
  }

  float cloudDensity(vec3 direction, float footprint) {
    float turn = cloudDrift;
    vec3 drifted = vec3(cos(turn) * direction.x + sin(turn) * direction.z, direction.y,
      -sin(turn) * direction.x + cos(turn) * direction.z);
    if (cloudMapped > 0.5) {
      return cloudMapDensity(drifted, footprint);
    }

    // Mid-latitude cyclones wind the field into spirals: counter-clockwise in the north, clockwise in the south.
    vec3 wound = drifted;
    for (int index = 0; index < ${VORTICES.length}; index++) {
      vec3 centre = cloudVortices[index];
      float distance = acos(clamp(dot(wound, centre), -1.0, 1.0));
      wound = cloudTurn(wound, centre, sign(centre.y) * 2.6 * exp(-pow(distance / 0.2, 2.0)));
    }

    // Squashed north-south, so weather stretches along the parallels as the prevailing winds draw it out.
    vec3 stretched = wound * vec3(1.0, 1.6, 1.0);
    vec3 swirl = vec3(
      cloudFractal(stretched + vec3(0.0, cloudTime, 0.0), 1.4, footprint, 3, 0.0),
      cloudFractal(stretched + vec3(5.2, 1.3 - cloudTime, 2.8), 1.4, footprint, 3, 0.0),
      cloudFractal(stretched + vec3(1.7, 9.2, cloudTime), 1.4, footprint, 3, 0.0)) - 0.5;
    vec3 point = stretched + swirl * 0.7 + cloudTime * 0.3;

    // Weather systems set where cloud can form; cumulus detail fills them, so their edges break into cells and wisps.
    float systems = cloudFractal(point, 2.5, footprint, 4, 0.0);
    float cells = cloudFractal(point * vec3(1.0, 0.62, 1.0) + 3.1, 24.0, footprint, ${CLOUD_OCTAVES}, 0.65);

    // Wet equator and storm tracks, dry subtropics: the bands of the general circulation.
    float latitude = abs(asin(clamp(drifted.y, -1.0, 1.0)));
    float band = 0.06 * exp(-pow(latitude / 0.12, 2.0)) - 0.08 * exp(-pow((latitude - 0.42) / 0.13, 2.0))
      + 0.06 * exp(-pow((latitude - 0.95) / 0.22, 2.0));
    float field = systems + band + (cells - 0.5) * 0.6;
    float threshold = mix(0.7, 0.4, cloudCover);
    float density = smoothstep(threshold, threshold + 0.22, field);
    // Thin cloud stays thin and the cores turn opaque, rather than one even veil.
    return density * density * (3.0 - 2.0 * density);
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
    // Cloud between this point and the sun shades it: tops facing the sun are bright, their lee sides grey-blue.
    vec3 up = normalize(vObjectUp);
    float above = cloudDensity(normalize(up + cloudSun * 0.006), footprint);
    float shade = clamp(1.0 - 0.55 * max(above - density * 0.6, 0.0), 0.45, 1.0);
    vec3 lit = mix(vec3(0.62, 0.68, 0.78), vec3(1.0, 0.99, 0.96), shade);
    gl_FragColor = vec4(lit * (0.003 + 0.997 * sunlight), density * cloudOpacity);
    #include <colorspace_fragment>
  }
`;

export type CloudLayer = {
  /** Shared with any material that includes `cloudGlsl`. */
  uniforms: CloudUniforms;
  /** `cover` runs from 0 (clear sky; the deck is hidden) to 1 (overcast); `opacity` from 0 (invisible) to 1. */
  update(delta: number, cover: number, opacity: number, sunInGlobe: THREE.Vector3): void;
  /** Real cloud imagery (equirectangular, brighter is cloudier); null returns to the procedural field. */
  setMap(map: THREE.Texture | null): void;
  dispose(): void;
};

/**
 * A deck of clouds, from imagery or procedural, just above the globe, drifting and reshaping slowly; the globe darkens under it.
 * Add it to the globe's spinning frame; `lightDirection` is the view-space sun the globe is lit by, shared by reference.
 */
export const createCloudLayer = (parent: THREE.Object3D, lightDirection: THREE.Vector3): CloudLayer => {
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const uniforms: CloudUniforms = {
    cloudCover: { value: 0 },
    cloudOpacity: { value: 1 },
    cloudTime: { value: 0 },
    cloudDrift: { value: 0 },
    cloudSun: { value: new THREE.Vector3(0, 1, 0) },
    cloudMap: { value: blank },
    cloudMapped: { value: 0 },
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
    setMap: (map) => {
      uniforms.cloudMap.value = map ?? blank;
      uniforms.cloudMapped.value = map ? 1 : 0;
    },
    dispose: () => {
      blank.dispose();
      parent.remove(deck);
      geometry.dispose();
      material.dispose();
    },
  };
};
