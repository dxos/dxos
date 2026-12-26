//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import {
  type GeoMarker,
  Globe,
  type GlobeController,
  Map,
  type MapController,
  WorldMap,
  globeStyles,
  useTopology,
} from '@dxos/react-ui-geo';
import * as Hooks from '@dxos/react-ui/Hooks';

import { useShowcase } from './ShowcaseProvider.tsx';

const useMarkers = (): GeoMarker[] => {
  const { companies } = useShowcase();
  return useMemo(() => companies.map(({ id, name, location }) => ({ id, title: name, location })), [companies]);
};

/** `Map`: a pin for each company on street map tiles; the map centres on the selected one. */
export const MapView = () => {
  const { selected, onSelect } = useShowcase();
  const markers = useMarkers();
  const [controller, setController] = useState<MapController | null>(null);
  const location = markers.find(({ id }) => id === selected)?.location;
  useEffect(() => {
    if (location) {
      controller?.setCenter(location);
    }
  }, [controller, location]);
  return (
    <Map.Root ref={setController}>
      <Map.Viewport>
        <Map.Tiles />
        <Map.Markers markers={markers} onSelect={onSelect} />
      </Map.Viewport>
    </Map.Root>
  );
};

/** `WorldMap` (globe): the earth turns to the selected company. */
export const GlobeView = () => {
  const { selected } = useShowcase();
  const markers = useMarkers();
  return <WorldMap markers={markers} selected={selected} view='globe' />;
};

const POINT_STYLE = { pointRadius: 3, fillStyle: 'rgb(59, 130, 246)' };

/** `Globe` in a flat projection (Natural Earth): the whole world, turned so the selected company is on the middle line. */
export const FlatGlobeView = () => {
  const { selected } = useShowcase();
  const markers = useMarkers();
  const themeMode = Hooks.useThemeMode();
  // The default points are sized for dense clusters; a few companies on a whole world need larger ones.
  const styles = useMemo(() => ({ ...globeStyles(themeMode), point: POINT_STYLE }), [themeMode]);
  const topology = useTopology();
  const [controller, setController] = useState<GlobeController | null>(null);
  const location = markers.find(({ id }) => id === selected)?.location;
  const features = useMemo(
    () => ({ points: markers.map(({ location }) => location), selected: location ? [location] : [] }),
    [markers, location],
  );
  useEffect(() => {
    if (location) {
      // Rejects when a newer selection interrupts the turn, which is expected.
      controller
        ?.flyTo({ lat: 0, lng: location.lng }, { path: 'axis', duration: 600, msPerRadian: 400 })
        .catch(() => {});
    }
  }, [controller, location]);
  return (
    <Globe.Root zoom={1} ref={setController}>
      <Globe.Viewport>
        <Globe.Canvas
          topology={topology}
          projection='natural-earth'
          fit='contain'
          styles={styles}
          features={features}
        />
      </Globe.Viewport>
    </Globe.Root>
  );
};
