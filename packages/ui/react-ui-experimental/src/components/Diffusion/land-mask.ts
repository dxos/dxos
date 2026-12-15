//
// Copyright 2026 DXOS.org
//

import { geoEquirectangular, geoPath } from 'd3';
import * as THREE from 'three';
import { feature } from 'topojson-client';
import { type Topology } from 'topojson-specification';

import { type CountriesResolution, loadTopology } from '@dxos/react-ui-geo/data';

import cloudsUrl from './assets/earth-clouds.jpg?url';
import imageryUrl from './assets/earth-color.jpg?url';
import elevationUrl from './assets/earth-elevation.jpg?url';
import lightsUrl from './assets/earth-lights.jpg?url';
import { type ElevationMap } from './diffusion-scene.ts';

/**
 * Rasterizes Natural Earth land into an equirectangular mask (white land, black sea) with longitude -180° at the
 * left edge and north at the top, matching the UV layout of three's SphereGeometry.
 */
export const createLandMask = (topology: Topology, width = 2048): THREE.CanvasTexture => {
  const height = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas unavailable.');
  }

  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  const land = topology.objects.land ?? topology.objects.countries;
  if (land) {
    const projection = geoEquirectangular()
      .scale(width / (2 * Math.PI))
      .translate([width / 2, height / 2]);
    context.beginPath();
    geoPath(projection, context)(feature(topology, land));
    context.fillStyle = '#fff';
    context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
};

const createCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('2D canvas unavailable.');
  }
  return { canvas, context };
};

/** Loads the world atlas at `resolution` and rasterizes its land. */
export const loadLandMask = async (resolution: CountriesResolution = '50m'): Promise<THREE.CanvasTexture> =>
  createLandMask(await loadTopology(resolution));

/**
 * Blurs `values` (row-major, `width` × `height`) in place with a Gaussian of `sigma` texels, wrapping east-west and
 * clamping at the poles. Done in floating point so the 8-bit source's steps become slopes rather than terraces.
 */
const gaussianBlur = (values: Float32Array, width: number, height: number, sigma: number) => {
  const radius = Math.ceil(sigma * 3);
  const weights = Array.from({ length: radius * 2 + 1 }, (_, index) =>
    Math.exp(-((index - radius) ** 2) / (2 * sigma * sigma)),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const kernel = weights.map((weight) => weight / total);
  const scratch = new Float32Array(values.length);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      let sum = 0;
      for (let offset = -radius; offset <= radius; offset++) {
        sum += kernel[offset + radius] * values[row * width + ((column + offset + width) % width)];
      }
      scratch[row * width + column] = sum;
    }
  }
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      let sum = 0;
      for (let offset = -radius; offset <= radius; offset++) {
        const source = Math.min(height - 1, Math.max(0, row + offset));
        sum += kernel[offset + radius] * scratch[source * width + column];
      }
      values[row * width + column] = sum;
    }
  }
};

/**
 * Loads Earth's land elevation (NASA Blue Marble, GEBCO 2008 topography, public domain), downscaled to 4096×2048
 * and laid out like the land mask. It is lightly blurred (`sigma` texels) in floating point and kept at half-float
 * precision, so the map's 8-bit heights and JPEG blocks do not shade as terraces and speckle once lit as relief.
 */
export const loadElevationMap = async (sigma = 0.6): Promise<ElevationMap> => {
  const image = await new THREE.ImageLoader().loadAsync(elevationUrl);
  const { width, height } = image;
  const { context } = createCanvas(width, height);
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;

  // Image rows run north to south; texture rows run from v = 0 (south) up.
  const values = new Float32Array(width * height);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      values[(height - 1 - row) * width + column] = pixels[(row * width + column) * 4] / 255;
    }
  }
  gaussianBlur(values, width, height, sigma);

  const data = new Uint16Array(values.length);
  for (let index = 0; index < values.length; index++) {
    data[index] = THREE.DataUtils.toHalfFloat(values[index]);
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RedFormat, THREE.HalfFloatType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, width, height };
};

/** Loads Earth's true colour, cloud-free (NASA Blue Marble Next Generation, July 2004, public domain), at 4096×2048. */
export const loadImagery = async (): Promise<THREE.Texture> => {
  const texture = await new THREE.TextureLoader().loadAsync(imageryUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
};

/** NASA Blue Marble clouds (Terra MODIS, one day in 2001): equirectangular, brighter is cloudier. */
export const loadCloudMap = async (fresh = false): Promise<THREE.Texture> => {
  // A query string skips the browser's cached copy, so a retry fetches the image again.
  const url = fresh ? `${cloudsUrl}${cloudsUrl.includes('?') ? '&' : '?'}t=${Date.now()}` : cloudsUrl;
  const texture = await new THREE.TextureLoader().loadAsync(url);
  // Read as data, not colour: the shader takes the grey level as cloud density.
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
};

/** NASA Black Marble 2016 (Suomi NPP VIIRS): city lights at night, equirectangular, on black. */
export const loadLightsMap = async (): Promise<THREE.Texture> => {
  const texture = await new THREE.TextureLoader().loadAsync(lightsUrl);
  // Decoded as sRGB, so faint towns stay faint and city cores carry the brightness, as they do in radiance.
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
};
