//
// Copyright 2026 DXOS.org
//

import { geoEquirectangular, geoPath } from 'd3';
import * as THREE from 'three';
import { feature } from 'topojson-client';
import { type Topology } from 'topojson-specification';

import { type CountriesResolution, loadTopology } from '@dxos/react-ui-geo/data';

import elevationUrl from './assets/earth-elevation.jpg?url';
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

/** Loads the world atlas at `resolution` and rasterizes its land. */
export const loadLandMask = async (resolution: CountriesResolution = '50m'): Promise<THREE.CanvasTexture> =>
  createLandMask(await loadTopology(resolution));

/**
 * Loads Earth's land elevation (NASA Blue Marble, GEBCO 2008 topography, public domain), downscaled to 2048×1024
 * and laid out like the land mask.
 */
export const loadElevationMap = async (): Promise<ElevationMap> => {
  const texture = await new THREE.TextureLoader().loadAsync(elevationUrl);
  texture.wrapS = THREE.RepeatWrapping;
  return { texture, width: 2048, height: 1024 };
};
