//
// Copyright 2026 DXOS.org
//

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { log } from '@dxos/log';

import { type SceneContext } from '../../three/index.ts';
import { cloudGlsl, createCloudLayer } from './cloud-layer.ts';
import { createFlightLayer, globeDirection } from './flight-layer.ts';
import { OBLIQUITY, solarPosition } from './solar.ts';

export type DiffusionOptions = {
  /** Runs the reaction-diffusion pattern; when false the globe shows only its base, ocean and mask. */
  grow: boolean;
  /** Gray-Scott feed rate: how fast the substrate (u) is replenished. */
  feed: number;
  /** Gray-Scott kill rate: how fast the catalyst (v) decays. */
  kill: number;
  /** Simulation steps run per frame. */
  steps: number;
  /**
   * The moment shown, in ms since the Unix epoch: it sets Earth's place on its orbit (where the sun stands) and its turn
   * about its axis (which side faces the sun). The clock restarts here whenever this changes.
   */
  time: number;
  /** Simulated seconds that pass each real second (0 stops the clock; 3600 runs an hour a second). */
  timeScale: number;
  /** Height of the relief the pattern raises on the surface. */
  relief: number;
  /** Colour where the catalyst is absent. */
  base: string;
  /** Colour where the catalyst has grown. */
  pattern: string;
  /** Colour outside the mask, where nothing grows. */
  ocean: string;
  /** Blend of the land toward the true-colour imagery, 0 to 1 (no effect without imagery). */
  imagery: number;
  /** Colour of the highest land, blended in from `base` with elevation (no effect without an elevation map). */
  peak: string;
  /** Colour of the atmosphere's rim and of the fog. */
  glow: string;
  /** Density of the atmospheric fog, thickest toward the limb (0 for none). */
  fog: number;
  /** Height of the relief the elevation map raises on land (0 for flat). */
  terrain: number;
  /** Fractal detail added to the relief below the elevation map's resolution, on high and steep land (0 for none). */
  detail: number;
  /** Cloud cover, from 0 (clear sky) to 1 (overcast); the clouds drift and cast shadows on the ground. */
  clouds: number;
  /** Opacity of the clouds and depth of their shadows, from 0 to 1. */
  cloudOpacity: number;
  /** Brightness of the city lights on the night side (0 for none; needs a lights map). */
  lights: number;
  lightsColor: string;
  /**
   * A place on the globe, as latitude and longitude in degrees: the camera pans over it whenever it changes after the
   * first frame (which keeps the starting view).
   */
  location: [number, number] | null;
  /** Turns the camera with the globe, so `location` stays in view through the day; turning it on pans over `location`. */
  pin: boolean;
  /** Aircraft flying between major airports, each trailing its path (0 for none). */
  flights: number;
  flightColor: string;
  /** Ground speed of the aircraft as a multiple of an airliner's 900 km/h, in simulated time, so they stop with the clock. */
  flightSpeed: number;
};

/** An equirectangular height map (brighter is higher), laid out like the mask, with its size in texels. */
export type ElevationMap = {
  texture: THREE.Texture;
  width: number;
  height: number;
};

/** A camera placement around a unit globe at the origin; `DiffusionScene.getView` reads the current one. */
export type DiffusionView = {
  /** Camera position in world units; it always looks at the globe's center. */
  position: [number, number, number];
  /** Where the globe's center sits on screen, in half-heights of the view from its middle (x right, y up). */
  offset?: [number, number];
};

export type DiffusionScene = {
  /**
   * False where the device cannot render to float or half-float textures: the pattern is then never simulated and
   * the globe shows only its base, ocean and mask.
   */
  readonly supported: boolean;
  update(delta: number, options: DiffusionOptions): void;
  /** Drops catalyst where the ray through `pointer` (normalized device coordinates) meets the globe. */
  paint(pointer: THREE.Vector2): void;
  /** Stops painting until the next `paint`. */
  release(): void;
  /** Turns drag-to-orbit and wheel zoom on or off (off while painting). */
  setOrbit(enabled: boolean): void;
  /** Clears the surface and scatters fresh seeds. */
  reset(): void;
  /** The current camera placement, to pass back as a starting `view`. */
  getView(): DiffusionView;
  /** The moment the scene's clock has reached, in ms since the Unix epoch (NaN before the first frame). */
  getTime(): number;
  setView(view: DiffusionView): void;
  /**
   * Confines growth to where the equirectangular `mask`'s red channel is set (e.g. land on an Earth map);
   * `null` lets the pattern cover the whole globe.
   */
  setMask(mask: THREE.Texture | null): void;
  /** Colours land from an equirectangular true-colour image laid out like the mask; `null` keeps the palette. */
  setImagery(imagery: THREE.Texture | null): void;
  /** Equirectangular cloud image drawn as the cloud deck in place of procedural clouds. */
  setCloudMap(map: THREE.Texture | null): void;
  /** Equirectangular night-lights image (brighter is brighter at night), shown on the night side. */
  setLightsMap(map: THREE.Texture | null): void;
  /** Lights land as relief over `elevation`; `null` leaves it flat. */
  setElevation(elevation: ElevationMap | null): void;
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

/** Enough that a masked globe still gets several seeds on land, at a grid `SEED_GRID` texels high. */
const SEEDS = 64;
const SEED_GRID = 256;
/** Seed radius as a fraction of a half-turn, at a grid `SEED_GRID` texels high. */
const SEED_RADIUS = 0.04;
const BRUSH_RADIUS = 0.035;

/** An airliner's 900 km/h over a globe of Earth's 6371 km radius, in radians per second. */
const AIRLINER_SPEED = 900 / 3600 / 6371;

/** Duration of the camera's pan to a new `location`: a base in seconds plus seconds per radian of arc, so long pans are not rushed. */
const PAN_SECONDS = 1.5;
const PAN_SECONDS_PER_RADIAN = 0.8;

/** How far the visible sun sits from the globe, inside the camera's far plane. */
const SUN_DISTANCE = 60;
/** Width of the sun's glow, as an angle across the sky in radians. */
const SUN_GLOW = 0.12;

/** Where the sun stands for a camera without a starting view: behind the globe, a little up and to the right. */
const SUN_BEHIND = new THREE.Vector3(0.7, 0.4, -1).normalize();

/** Converts the elevation map's per-texel rise into a slope the `terrain` option reads on a 0–20 scale. */
const TERRAIN_SCALE = 32;

/** Lowest frequency of the fractal detail, in cycles per radian: about the maps' own texel. */
const DETAIL_FREQUENCY = 500;
/** Octaves of fractal detail; each fades in only once it spans a few pixels. */
const DETAIL_OCTAVES = 6;
/** Slope the fractal relief adds per unit of `detail` and `terrain`. */
const DETAIL_GAIN = 0.1;
/** Displacement of the map lookups, in texels of the 4096-wide imagery. */
const DETAIL_WARP = 3;
/** Perturbation of the land mask around its 0.5 shoreline. */
const DETAIL_COAST = 0.6;
/** Lowest frequency of the ocean's texture, in cycles per radian: a fine grain about a map texel across. */
const OCEAN_FREQUENCY = 400;
/** Brightness variation of the ocean's texture. */
const OCEAN_TEXTURE = 0.18;
/** Brightness variation the fractal detail gives the land colour. */
const DETAIL_SHADE = 0.3;

/** Altitude over which air thins by a factor of e, in globe radii (Earth's is about 0.0013; thickened to read). */
const ATMOSPHERE_SCALE_HEIGHT = 0.012;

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
  uniform sampler2D mask;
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

    // Outside the mask the substrate is held full and the catalyst absent, so the pattern stops at the coast.
    if (texture2D(mask, vUv).r < 0.5) {
      u = 1.0;
      v = 0.0;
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
  varying vec3 vObjectUp;
  varying vec3 vObjectEast;
  varying vec3 vObjectNorth;
  void main() {
    vUv = uv;
    // The sphere's local east/north frame, in view space, along which the pattern's slope tilts the normal.
    vec3 up = normalize(position);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), up) + vec3(1e-5, 0.0, 0.0));
    vUp = normalMatrix * up;
    vEast = normalMatrix * east;
    vNorth = normalMatrix * cross(up, east);
    vObjectUp = up;
    vObjectEast = east;
    vObjectNorth = cross(up, east);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const globeFragment = /* glsl */ `
  uniform sampler2D state;
  uniform vec2 texel;
  uniform float relief;
  uniform float growth;
  uniform float fog;
  uniform vec3 fogColor;
  uniform vec3 lightDirection;
  uniform vec3 baseColor;
  uniform vec3 patternColor;
  uniform vec3 oceanColor;
  uniform vec3 peakColor;
  uniform sampler2D imageryMap;
  uniform float imagery;
  uniform sampler2D mask;
  uniform sampler2D elevationMap;
  uniform vec2 elevationTexel;
  uniform float terrain;
  uniform float detail;
  uniform sampler2D lightsMap;
  uniform float lights;
  uniform vec3 lightsColor;
  varying vec3 vObjectUp;
  varying vec3 vObjectEast;
  varying vec3 vObjectNorth;
  varying vec2 vUv;
  varying vec3 vUp;
  varying vec3 vEast;
  varying vec3 vNorth;
  varying vec3 vViewPosition;

  float height(vec2 uv) {
    return growth * smoothstep(0.08, 0.32, texture2D(state, uv).y);
  }

  // Texture-space derivatives of vUv, taken once in uniform control flow so lookups inside branches can use them.
  vec2 uvDx;
  vec2 uvDy;

  // Cubic B-spline weights along one axis.
  vec4 cubicWeights(float fraction) {
    vec4 distance = vec4(1.0, 2.0, 3.0, 4.0) - fraction;
    vec4 cubed = distance * distance * distance;
    float first = cubed.x;
    float second = cubed.y - 4.0 * cubed.x;
    float third = cubed.z - 4.0 * cubed.y + 6.0 * cubed.x;
    return vec4(first, second, third, 6.0 - first - second - third) / 6.0;
  }

  // Bicubic B-spline lookup folded into four bilinear taps: smooth in value and slope across texels, where bilinear
  // shades in visible square facets once magnified.
  vec4 textureBicubic(sampler2D map, vec2 uv) {
    vec2 size = vec2(textureSize(map, 0));
    vec2 position = uv * size - 0.5;
    vec2 fraction = fract(position);
    position -= fraction;
    vec4 weightsX = cubicWeights(fraction.x);
    vec4 weightsY = cubicWeights(fraction.y);
    vec4 sums = vec4(weightsX.xz + weightsX.yw, weightsY.xz + weightsY.yw);
    vec4 offset = (position.xxyy + vec2(-0.5, 1.5).xyxy + vec4(weightsX.yw, weightsY.yw) / sums) / size.xxyy;
    vec4 tap0 = textureGrad(map, offset.xz, uvDx, uvDy);
    vec4 tap1 = textureGrad(map, offset.yz, uvDx, uvDy);
    vec4 tap2 = textureGrad(map, offset.xw, uvDx, uvDy);
    vec4 tap3 = textureGrad(map, offset.yw, uvDx, uvDy);
    float blendX = sums.x / (sums.x + sums.y);
    float blendY = sums.z / (sums.z + sums.w);
    return mix(mix(tap3, tap2, blendX), mix(tap1, tap0, blendX), blendY);
  }

  float elevation(vec2 uv) {
    return textureBicubic(elevationMap, uv).r;
  }

  float hash(vec3 point) {
    point = fract(point * 0.3183099 + 0.1);
    point *= 17.0;
    return fract(point.x * point.y * point.z * (point.x + point.y + point.z));
  }

  float valueNoise(vec3 point) {
    vec3 cell = floor(point);
    vec3 offset = fract(point);
    offset = offset * offset * (3.0 - 2.0 * offset);
    return mix(
      mix(mix(hash(cell), hash(cell + vec3(1, 0, 0)), offset.x),
          mix(hash(cell + vec3(0, 1, 0)), hash(cell + vec3(1, 1, 0)), offset.x), offset.y),
      mix(mix(hash(cell + vec3(0, 0, 1)), hash(cell + vec3(1, 0, 1)), offset.x),
          mix(hash(cell + vec3(0, 1, 1)), hash(cell + vec3(1, 1, 1)), offset.x), offset.y),
      offset.z);
  }

  // Fractal noise below the maps' resolution, measured on the sphere so it has no seam. Each octave fades in once its
  // wavelength spans a few pixels (footprint is radians per pixel), so zooming in adds finer detail and zooming out
  // drops it before it can alias. Ridged octaves crease like eroded ranges.
  float fractal(vec3 direction, float footprint, float ridged, float frequency) {
    float sum = 0.0;
    float amplitude = 0.5;
    for (int octave = 0; octave < ${DETAIL_OCTAVES}; octave++) {
      float fade = smoothstep(1.5, 4.0, 1.0 / (frequency * footprint));
      float value = valueNoise(direction * frequency + float(octave) * 17.31);
      value = mix(value, 1.0 - abs(2.0 * value - 1.0), ridged);
      sum += amplitude * fade * (value - 0.5);
      frequency *= 2.03;
      amplitude *= 0.5;
    }
    return sum;
  }

  ${cloudGlsl}

  void main() {
    uvDx = dFdx(vUv);
    uvDy = dFdy(vUv);
    // vUv jumps from 1 to 0 at the antimeridian; without this the lookup there drops to the coarsest mip, a seam line.
    uvDx.x -= floor(uvDx.x + 0.5);
    uvDy.x -= floor(uvDy.x + 0.5);
    float footprint = max(length(fwidth(vObjectUp)), 1e-7);

    float h = height(vUv);
    float slopeEast = height(vUv + vec2(texel.x, 0.0)) - height(vUv - vec2(texel.x, 0.0));
    float slopeNorth = height(vUv + vec2(0.0, texel.y)) - height(vUv - vec2(0.0, texel.y));

    vec3 base = normalize(vObjectUp);
    vec2 warp = vec2(0.0);
    float coast = 0.0;
    if (detail > 0.0) {
      // Bends the map lookups by about a texel, so texel edges and coastline steps turn into organic shapes.
      warp = vec2(fractal(base + 3.7, footprint, 0.0, ${DETAIL_FREQUENCY.toFixed(1)}), fractal(base - 5.3, footprint, 0.0, ${DETAIL_FREQUENCY.toFixed(1)})) * detail
        * ${DETAIL_WARP.toFixed(1)} / vec2(4096.0, 2048.0);
      coast = fractal(base + 9.1, footprint, 1.0, ${DETAIL_FREQUENCY.toFixed(1)}) * detail * ${DETAIL_COAST.toFixed(2)};
    }

    float shore = textureBicubic(mask, vUv + warp).r + coast;
    float shoreWidth = max(fwidth(shore), 0.02);
    float land = smoothstep(0.5 - shoreWidth, 0.5 + shoreWidth, shore);
    // East-west texels narrow toward the poles, so the same step in height there is a steeper slope.
    float parallel = max(cos((vUv.y - 0.5) * 3.141592653589793), 0.2);
    vec2 span = elevationTexel;
    float riseEast = (elevation(vUv + vec2(span.x, 0.0)) - elevation(vUv - vec2(span.x, 0.0))) / parallel;
    float riseNorth = elevation(vUv + vec2(0.0, span.y)) - elevation(vUv - vec2(0.0, span.y));
    float lift = terrain * ${TERRAIN_SCALE.toFixed(1)} * land;
    slopeEast = relief * slopeEast + lift * riseEast;
    slopeNorth = relief * slopeNorth + lift * riseNorth;

    // Relief below the elevation map's resolution: strongest where land is high and steep, so ranges gain ridges while
    // plains keep only a faint grain. Measured over a fraction of a pixel, below the finest octave that is shown.
    float grain = 0.0;
    if (detail > 0.0 && land > 0.0) {
      float roughness = clamp(0.15 + elevation(vUv) * 1.5 + length(vec2(riseEast, riseNorth)) * 40.0, 0.0, 1.5);
      float strength = detail * terrain * land * roughness * ${DETAIL_GAIN.toFixed(2)};
      float step = footprint * 0.5;
      grain = fractal(base, footprint, 0.6, ${DETAIL_FREQUENCY.toFixed(1)});
      float east = fractal(normalize(base + normalize(vObjectEast) * step), footprint, 0.6, ${DETAIL_FREQUENCY.toFixed(1)});
      float north = fractal(normalize(base + normalize(vObjectNorth) * step), footprint, 0.6, ${DETAIL_FREQUENCY.toFixed(1)});
      float scale = strength / (step * ${DETAIL_FREQUENCY.toFixed(1)});
      slopeEast += (east - grain) * scale;
      slopeNorth += (north - grain) * scale;
    }

    vec3 normal = normalize(normalize(vUp) - (slopeEast * normalize(vEast) + slopeNorth * normalize(vNorth)));

    vec3 light = normalize(lightDirection);
    vec3 viewDirection = normalize(-vViewPosition);
    float diffuse = max(dot(normal, light), 0.0) * cloudShade(base, footprint);

    // Hypsometric tint: lowlands keep the base colour, high ground (and the ice sheets) shades toward the peak colour.
    vec3 landColor = mix(baseColor, peakColor, smoothstep(0.04, 0.55, elevation(vUv)));
    landColor = mix(landColor, textureBicubic(imageryMap, vUv + warp).rgb, imagery);
    landColor *= 1.0 + grain * detail * ${DETAIL_SHADE.toFixed(2)};
    // Faint swell on the open ocean, so its dark expanse has texture rather than one flat tone.
    vec3 sea = oceanColor * (1.0 + fractal(base * 1.0 + 21.7, footprint, 0.0, ${OCEAN_FREQUENCY.toFixed(1)}) * ${OCEAN_TEXTURE.toFixed(2)});
    vec3 albedo = mix(sea, mix(landColor, patternColor, h), land);
    vec3 color = albedo * (0.04 + 0.96 * diffuse);

    // City lights glow only where the sun has set, dimmed where cloud lies over them.
    if (lights > 0.0) {
      float night = 1.0 - smoothstep(-0.12, 0.06, dot(normalize(vUp), light));
      float city = textureGrad(lightsMap, vUv, uvDx, uvDy).r;
      if (detail > 0.0) {
        // Breaks the map's 10 km glow into clusters of lights as the camera closes in.
        city *= clamp(1.0 + fractal(base + 31.0, footprint, 0.0, 1500.0) * 2.5 * detail, 0.0, 2.0);
      }
      float veil = cloudCover > 0.0 ? cloudDensity(base, footprint) * cloudOpacity : 0.0;
      color += lightsColor * city * night * lights * (1.0 - 0.85 * veil) * 1.6;
    }

    // Aerial perspective: the line of sight crosses more air toward the limb, so the haze thickens there.
    vec3 surfaceNormal = normalize(vUp);
    float grazing = 1.0 - max(dot(surfaceNormal, viewDirection), 0.0);
    float haze = clamp(fog * (0.15 + 0.85 * pow(grazing, 2.5)), 0.0, 1.0);
    vec3 hazeColor = fogColor * (0.03 + 0.97 * smoothstep(-0.1, 0.3, dot(surfaceNormal, light)));
    color = mix(color, hazeColor, haze);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
    // Triangular dither of one 8-bit step: dark gradients across the sphere otherwise quantize into visible bands.
    vec2 pixel = gl_FragCoord.xy;
    float dither = fract(sin(dot(pixel, vec2(12.9898, 78.233))) * 43758.5453)
      + fract(sin(dot(pixel, vec2(39.3468, 11.1353))) * 24634.6345) - 1.0;
    gl_FragColor.rgb += dither / 255.0;
  }
`;

const atmosphereVertex = /* glsl */ `
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

/**
 * Single-scattering limb of a thin atmosphere around a unit globe at the origin. Each view ray that misses the
 * globe passes it at some altitude; air density falls off exponentially with altitude, so the halo is a thin band
 * hugging the surface that fades into space. It is lit only where its closest point faces the sun, with Rayleigh
 * scattering giving the blue and a forward-peaked Mie lobe the bright rim when the sun is behind the globe.
 */
const atmosphereFragment = /* glsl */ `
  uniform vec3 glowColor;
  uniform vec3 sunDirection;
  uniform float density;
  varying vec3 vWorldPosition;

  const float SCALE_HEIGHT = ${ATMOSPHERE_SCALE_HEIGHT.toFixed(4)};
  const float MIE_G = 0.8;

  void main() {
    vec3 ray = normalize(vWorldPosition - cameraPosition);
    vec3 closest = cameraPosition + ray * max(dot(-cameraPosition, ray), 0.0);
    float altitude = length(closest) - 1.0;
    // Rays that meet the globe are shaded by the surface's own haze.
    if (altitude < 0.0) {
      discard;
    }

    float opticalDepth = density * exp(-altitude / SCALE_HEIGHT);
    float scattered = 1.0 - exp(-opticalDepth);
    float daylight = smoothstep(-0.25, 0.2, dot(normalize(closest), sunDirection));

    float mu = dot(ray, sunDirection);
    float rayleigh = 0.75 * (1.0 + mu * mu);
    float mie = (1.0 - MIE_G * MIE_G) / pow(1.0 + MIE_G * MIE_G - 2.0 * MIE_G * mu, 1.5) * 0.08;

    vec3 color = scattered * daylight * (glowColor * rayleigh + vec3(1.0, 0.92, 0.8) * mie);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * Initial state: substrate everywhere, with catalyst in round seeds scattered evenly over the sphere. Seed count and
 * radius are fixed in texels rather than on the sphere, so a finer grid fills in about as quickly as a coarse one.
 */
const createSeed = (width: number, height: number): THREE.DataTexture => {
  const density = height / SEED_GRID;
  const count = Math.round(SEEDS * density * density);
  const angularRadius = (SEED_RADIUS * Math.PI) / density;
  const threshold = Math.cos(angularRadius);
  const data = new Float32Array(width * height * 4);
  for (let index = 0; index < width * height; index++) {
    data[index * 4] = 1;
    data[index * 4 + 3] = 1;
  }

  const center = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const rowSpan = Math.ceil((angularRadius / Math.PI) * height) + 1;
  for (let seed = 0; seed < count; seed++) {
    const z = Math.random() * 2 - 1;
    const angle = Math.random() * Math.PI * 2;
    const ring = Math.sqrt(1 - z * z);
    center.set(ring * Math.cos(angle), z, ring * Math.sin(angle));
    // Only the texels around each seed are visited, since testing every texel against every seed is quadratic.
    const centerRow = Math.floor((Math.asin(z) / Math.PI + 0.5) * height);
    const centerColumn = Math.floor(((Math.atan2(center.z, -center.x) / (Math.PI * 2) + 1) % 1) * width);
    const columnSpan = Math.min(
      width / 2,
      Math.ceil(((angularRadius / (Math.PI * 2)) * width) / Math.max(Math.cos(Math.asin(z)), 0.02)) + 1,
    );
    for (let row = Math.max(0, centerRow - rowSpan); row <= Math.min(height - 1, centerRow + rowSpan); row++) {
      const lat = ((row + 0.5) / height - 0.5) * Math.PI;
      for (let offset = -columnSpan; offset <= columnSpan; offset++) {
        const column = (((centerColumn + offset) % width) + width) % width;
        const lon = ((column + 0.5) / width) * Math.PI * 2;
        direction.set(-Math.cos(lon) * Math.cos(lat), Math.sin(lat), Math.sin(lon) * Math.cos(lat));
        if (center.dot(direction) > threshold) {
          const index = (row * width + column) * 4;
          data[index] = 0.5;
          data[index + 1] = 0.25 + Math.random() * 0.05;
        }
      }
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
export const createDiffusionScene = (
  { scene, camera, renderer }: SceneContext,
  size: number,
  view?: DiffusionView,
): DiffusionScene => {
  const width = size * 2;
  const height = size;
  // WebGL2 renders to float targets only with EXT_color_buffer_float; half float is the fallback where it is missing,
  // and half-float targets can always be filtered linearly while float ones need OES_texture_float_linear.
  const extensions = renderer.extensions;
  const fullFloat = extensions.has('EXT_color_buffer_float');
  // Rendering into an incomplete framebuffer would fail on every pass, so the simulation does not run at all.
  const supported = fullFloat || extensions.has('EXT_color_buffer_half_float');
  if (!supported) {
    log.warn('device cannot render to float textures; the diffusion pattern is disabled');
  }
  const type = fullFloat ? THREE.FloatType : THREE.HalfFloatType;
  const filter = !fullFloat || extensions.has('OES_texture_float_linear') ? THREE.LinearFilter : THREE.NearestFilter;
  const createTarget = () => {
    const target = new THREE.WebGLRenderTarget(width, height, {
      type,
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
  const unmasked = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  unmasked.needsUpdate = true;
  const flat = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  flat.needsUpdate = true;

  const texel = new THREE.Vector2(1 / width, 1 / height);
  const simUniforms = {
    state: { value: seed as THREE.Texture },
    texel: { value: texel },
    feed: { value: 0 },
    kill: { value: 0 },
    brush: { value: new THREE.Vector4() },
    mask: { value: unmasked as THREE.Texture },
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

  // The world frame is the ecliptic's: +y is the pole of Earth's orbit and +x points to the March equinox. The tilt
  // frame is the celestial equator's, its pole leaning away from +x toward -z so June's sun (at -z) lights the north.
  const tilt = new THREE.Group();
  tilt.rotation.x = -OBLIQUITY;
  scene.add(tilt);
  const spin = new THREE.Group();
  tilt.add(spin);
  const flightLayer = createFlightLayer(spin, renderer);
  const lightDirection = new THREE.Vector3();
  const cloudLayer = createCloudLayer(spin, lightDirection);

  const globeUniforms = {
    state: { value: read.texture as THREE.Texture },
    texel: { value: texel },
    relief: { value: 0 },
    growth: { value: 1 },
    fog: { value: 0 },
    fogColor: { value: new THREE.Color() },
    lightDirection: { value: lightDirection },
    baseColor: { value: new THREE.Color() },
    patternColor: { value: new THREE.Color() },
    oceanColor: { value: new THREE.Color() },
    peakColor: { value: new THREE.Color() },
    imageryMap: { value: flat as THREE.Texture },
    imagery: { value: 0 },
    mask: { value: unmasked as THREE.Texture },
    elevationMap: { value: flat as THREE.Texture },
    elevationTexel: { value: new THREE.Vector2(1, 1) },
    terrain: { value: 0 },
    detail: { value: 0 },
    lightsMap: { value: flat as THREE.Texture },
    lights: { value: 0 },
    lightsColor: { value: new THREE.Color() },
    ...cloudLayer.uniforms,
  };
  const globeGeometry = new THREE.SphereGeometry(1, 192, 96);
  const globeMaterial = new THREE.ShaderMaterial({
    uniforms: globeUniforms,
    vertexShader: globeVertex,
    fragmentShader: globeFragment,
  });
  const globe = new THREE.Mesh(globeGeometry, globeMaterial);
  spin.add(globe);

  const atmosphereUniforms = {
    glowColor: { value: new THREE.Color() },
    sunDirection: { value: new THREE.Vector3() },
    density: { value: 1 },
  };
  const atmosphereGeometry = new THREE.SphereGeometry(1 + ATMOSPHERE_SCALE_HEIGHT * 8, 128, 64);
  const atmosphereMaterial = new THREE.ShaderMaterial({
    uniforms: atmosphereUniforms,
    vertexShader: atmosphereVertex,
    fragmentShader: atmosphereFragment,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const atmosphere = new THREE.Mesh(atmosphereGeometry, atmosphereMaterial);
  scene.add(atmosphere);

  // Orbiting about the globe's own axis keeps north up on screen, so a sideways drag turns the globe along its equator.
  camera.up.set(0, 1, 0).applyQuaternion(tilt.quaternion);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  // The orbit always pivots on the globe's center; moving the globe on screen is a separate offset of the view.
  controls.enablePan = false;
  controls.minDistance = 1.4;
  controls.maxDistance = 12;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.8;

  /** Where the globe's center sits on screen, in half-heights of the view from its middle (x right, y up). */
  const offset = new THREE.Vector2();
  // Without a view (from the constructor or `setView`) before the first frame, that frame swings the camera so the sun
  // stands as far behind the globe as `SUN_BEHIND` whatever the date, giving a lit crescent with its glow behind the limb.
  let placed = false;
  const globeAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt.quaternion);
  const spinRotation = new THREE.Quaternion();
  // Last frame's location (joined; undefined before the first frame), pin, and globe turn.
  let locationAt: string | undefined;
  let pinned = false;
  let pinnedSpin = 0;
  /** A camera pan under way, between directions in the globe's own frame. */
  let pan: { from: THREE.Vector3; to: THREE.Vector3; elapsed: number; duration: number } | undefined;
  const setView = ({ position, offset: [x, y] = [0, 0] }: DiffusionView) => {
    placed = true;
    pan = undefined;
    // An undamped update spends and clears any drag still coasting, so it cannot carry the camera off the new placement.
    controls.enableDamping = false;
    controls.update();
    camera.position.set(...position);
    offset.set(x, y);
    controls.update();
    controls.enableDamping = true;
  };
  if (view) {
    setView(view);
  }
  controls.update();

  const viewSize = new THREE.Vector2();
  const applyOffset = () => {
    renderer.getSize(viewSize);
    const halfHeight = viewSize.y / 2;
    camera.setViewOffset(viewSize.x, viewSize.y, -offset.x * halfHeight, offset.y * halfHeight, viewSize.x, viewSize.y);
  };
  applyOffset();

  // Shift-drag or right-drag moves the globe across the screen.
  let panFrom: THREE.Vector2 | undefined;
  const handlePanStart = (event: PointerEvent) => {
    if (event.altKey || !(event.shiftKey || event.button === 2)) {
      return;
    }
    panFrom = new THREE.Vector2(event.clientX, event.clientY);
    renderer.domElement.setPointerCapture(event.pointerId);
  };
  const handlePanMove = (event: PointerEvent) => {
    if (!panFrom) {
      return;
    }
    const halfHeight = Math.max(renderer.domElement.clientHeight, 1) / 2;
    offset.x += (event.clientX - panFrom.x) / halfHeight;
    offset.y -= (event.clientY - panFrom.y) / halfHeight;
    panFrom.set(event.clientX, event.clientY);
  };
  const handlePanEnd = () => {
    panFrom = undefined;
  };
  renderer.domElement.addEventListener('pointerdown', handlePanStart);
  renderer.domElement.addEventListener('pointermove', handlePanMove);
  renderer.domElement.addEventListener('pointerup', handlePanEnd);
  renderer.domElement.addEventListener('pointercancel', handlePanEnd);

  // Unit direction from the globe to the sun in the world (ecliptic) frame, moved by `time`; shaders take it in view space.
  const sun = new THREE.Vector3(1, 0, 0);
  const sunLight = new THREE.DirectionalLight(0xffffff, 3);
  const skyLight = new THREE.AmbientLight(0xffffff, 0.15);
  const sunTexture = createSunTexture();
  const sunMaterial = new THREE.SpriteMaterial({
    map: sunTexture,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sunDisc = new THREE.Sprite(sunMaterial);
  sunDisc.scale.setScalar(SUN_DISTANCE * SUN_GLOW);
  scene.add(sunLight, skyLight, sunDisc);
  const sunInGlobe = new THREE.Vector3();
  const globeRotation = new THREE.Quaternion();

  /** Earth's place on its orbit sets where the sun stands; its sidereal turn sets which meridian faces it. */
  const placeSun = (time: number) => {
    const { longitude, sidereal } = solarPosition(time);
    sun.set(Math.cos(longitude), 0, -Math.sin(longitude));
    spin.rotation.y = sidereal;
    sunLight.position.copy(sun).multiplyScalar(10);
    sunDisc.position.copy(sun).multiplyScalar(SUN_DISTANCE);
  };

  // Simulated time: restarts at the `time` option whenever that changes, and otherwise runs at `timeScale`.
  let clock = Number.NaN;
  let clockStart = Number.NaN;

  const raycaster = new THREE.Raycaster();
  const brush = simUniforms.brush.value;

  return {
    supported,
    update: (
      delta,
      {
        grow,
        feed,
        kill,
        steps,
        time,
        timeScale,
        relief,
        base,
        pattern,
        ocean,
        peak,
        imagery,
        glow,
        fog,
        flights,
        flightColor,
        flightSpeed,
        terrain,
        detail,
        clouds,
        cloudOpacity,
        lights,
        lightsColor,
        location,
        pin,
      },
    ) => {
      if (time !== clockStart) {
        clockStart = time;
        clock = time;
      } else {
        clock += delta * timeScale * 1000;
      }
      if (Number.isFinite(clock)) {
        placeSun(clock);
      }
      if (!placed) {
        placed = true;
        camera.position.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(SUN_BEHIND, sun));
      }
      spin.updateMatrixWorld();
      spin.getWorldQuaternion(spinRotation);
      const locationKey = location?.join() ?? '';
      if (location && ((locationAt !== undefined && locationKey !== locationAt) || (pin && !pinned))) {
        // The pan runs in the globe's own frame, so it lands on the place however far the globe turns meanwhile.
        const from = camera.position.clone().normalize().applyQuaternion(spinRotation.clone().invert());
        const to = globeDirection(...location);
        pan = { from, to, elapsed: 0, duration: PAN_SECONDS + from.angleTo(to) * PAN_SECONDS_PER_RADIAN };
      }
      locationAt = locationKey;
      pinned = pin;
      if (pan) {
        pan.elapsed += delta;
        const progress = Math.min(pan.elapsed / pan.duration, 1);
        // Smootherstep: zero speed and zero acceleration at both ends, so the pan eases in and settles gently.
        const eased = progress * progress * progress * (progress * (progress * 6 - 15) + 10);
        const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(pan.from, pan.to), eased);
        const direction = pan.from.clone().applyQuaternion(turn).applyQuaternion(spinRotation);
        camera.position.copy(direction.multiplyScalar(camera.position.length()));
        if (progress >= 1) {
          pan = undefined;
        }
      } else if (pin) {
        // Turning with the globe about its axis keeps the place where the user left it, including across a clock reset.
        camera.position.applyAxisAngle(globeAxis, spin.rotation.y - pinnedSpin);
      }
      pinnedSpin = spin.rotation.y;
      controls.update(delta);
      applyOffset();
      camera.updateMatrixWorld();
      lightDirection.copy(sun).transformDirection(camera.matrixWorldInverse);
      globe.updateMatrixWorld();
      sunInGlobe.copy(sun).applyQuaternion(globe.getWorldQuaternion(globeRotation).invert());
      cloudLayer.update(delta, clouds, cloudOpacity, sunInGlobe);
      flightLayer.update(
        delta,
        { count: flights, color: flightColor, speed: timeScale * flightSpeed * AIRLINER_SPEED },
        sunInGlobe,
      );
      atmosphereUniforms.sunDirection.value.copy(sun);
      simUniforms.feed.value = feed;
      simUniforms.kill.value = kill;
      const simulates = grow && supported;
      for (let step = 0; step < (simulates ? Math.round(steps) : 0); step++) {
        renderer.setRenderTarget(write);
        renderer.render(simScene, simCamera);
        [read, write] = [write, read];
        simUniforms.state.value = read.texture;
      }
      renderer.setRenderTarget(null);

      globeUniforms.state.value = read.texture;
      globeUniforms.relief.value = relief;
      globeUniforms.terrain.value = terrain;
      globeUniforms.detail.value = detail;
      globeUniforms.lights.value = globeUniforms.lightsMap.value === flat ? 0 : lights;
      globeUniforms.lightsColor.value.set(lightsColor);
      globeUniforms.growth.value = simulates ? 1 : 0;
      globeUniforms.baseColor.value.set(base);
      globeUniforms.patternColor.value.set(pattern);
      globeUniforms.oceanColor.value.set(ocean);
      globeUniforms.peakColor.value.set(peak);
      globeUniforms.imagery.value = globeUniforms.imageryMap.value === flat ? 0 : imagery;
      atmosphereUniforms.glowColor.value.set(glow);
      atmosphereUniforms.density.value = 1 + fog * 8;
      globeUniforms.fog.value = fog;
      globeUniforms.fogColor.value.set(glow);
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

    setOrbit: (enabled) => {
      controls.enabled = enabled;
    },

    getView: () => {
      const round = (value: number) => Math.round(value * 1000) / 1000;
      const [x, y, z] = camera.position.toArray().map(round);
      return { position: [x, y, z], offset: [round(offset.x), round(offset.y)] };
    },
    setView,
    getTime: () => clock,

    reset: () => {
      seed.dispose();
      seed = createSeed(width, height);
      simUniforms.state.value = seed;
    },

    setMask: (mask) => {
      simUniforms.mask.value = mask ?? unmasked;
      globeUniforms.mask.value = mask ?? unmasked;
    },

    setLightsMap: (map) => {
      globeUniforms.lightsMap.value = map ?? flat;
    },

    setCloudMap: (map) => {
      cloudLayer.setMap(map);
    },

    setImagery: (imagery) => {
      globeUniforms.imageryMap.value = imagery ?? flat;
    },

    setElevation: (elevation) => {
      globeUniforms.elevationMap.value = elevation?.texture ?? flat;
      globeUniforms.elevationTexel.value.set(1 / (elevation?.width ?? 1), 1 / (elevation?.height ?? 1));
    },

    dispose: () => {
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePanStart);
      renderer.domElement.removeEventListener('pointermove', handlePanMove);
      renderer.domElement.removeEventListener('pointerup', handlePanEnd);
      renderer.domElement.removeEventListener('pointercancel', handlePanEnd);
      camera.clearViewOffset();
      flightLayer.dispose();
      cloudLayer.dispose();
      scene.remove(sunLight, skyLight, sunDisc);
      sunLight.dispose();
      sunMaterial.dispose();
      sunTexture.dispose();
      scene.remove(tilt, atmosphere);
      unmasked.dispose();
      flat.dispose();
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

/** A soft white disc fading into a warm glow, drawn as the visible sun. */
const createSunTexture = () => {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.08, 'rgba(255, 250, 235, 1)');
    gradient.addColorStop(0.2, 'rgba(255, 220, 160, 0.35)');
    gradient.addColorStop(1, 'rgba(255, 180, 100, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};
