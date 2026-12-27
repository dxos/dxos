//
// Copyright 2018 DXOS.org
//

import {
  type GeoProjection,
  selection as d3Selection,
  easeLinear,
  easeSinOut,
  geoEquirectangular,
  geoMercator,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  geoTransverseMercator,
  interpolateNumber,
  transition,
} from 'd3';
import { type ControlPosition } from 'leaflet';
import React, {
  type PropsWithChildren,
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useResizeDetector } from 'react-resize-detector';
import { type Topology } from 'topojson-specification';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';
import { type ThemeMode } from '@dxos/ui-types';

import {
  GlobeContext,
  type GlobeContextType,
  type GlobeController,
  type Point,
  type Size,
  type Vector,
  useGlobeContext,
} from '../../hooks/index.ts';
import {
  type Features,
  type StyleSet,
  createAxisRotationTween,
  createLayers,
  createRotationTween,
  flyDuration,
  geoToPosition,
  positionToRotation,
  renderLayers,
  timer,
} from '../../util/index.ts';
import { ActionControls, type ControlProps, ZoomControls, controlPositions } from '../Toolbar/index.ts';

/**
 * https://developer.mozilla.org/en-US/docs/Web/SVG/Attribute
 */
const defaultStyles: Record<ThemeMode, StyleSet> = {
  light: {
    background: {
      fillStyle: '#EEE',
    },
    water: {
      fillStyle: '#555',
    },
    land: {
      fillStyle: '#999',
    },
    line: {
      strokeStyle: 'darkred',
    },
    point: {
      fillStyle: '#111111',
      strokeStyle: '#111111',
      strokeWidth: 1,
      pointRadius: 0.5,
    },
  },
  dark: {
    background: {
      fillStyle: '#111111',
    },
    water: {
      fillStyle: '#123E6A',
    },
    land: {
      fillStyle: '#032153',
    },
    line: {
      strokeStyle: '#111111',
    },
    point: {
      fillStyle: '#111111',
      strokeStyle: '#111111',
      strokeWidth: 1,
      pointRadius: 0.5,
    },
  },
};

export type ProjectionType = 'orthographic' | 'mercator' | 'transverse-mercator' | 'equirectangular' | 'natural-earth';

const projectionMap: Record<ProjectionType, () => GeoProjection> = {
  'orthographic': geoOrthographic,
  'mercator': geoMercator,
  'transverse-mercator': geoTransverseMercator,
  // The flat plate-carrée map (longitude and latitude straight to x and y), as a world-clock backdrop.
  'equirectangular': geoEquirectangular,
  // The whole world in a rounded outline, with little distortion of shape or area.
  'natural-earth': geoNaturalEarth1,
};

const SPHERE = { type: 'Sphere' } as const;

/**
 * The scale at zoom 1. With a `fit`, the sphere's projected bounds are measured at unit scale and
 * scaled to fit inside (`contain`) or fill (`cover`) the canvas, whatever the projection's shape.
 */
/** The unfitted globe's diameter as a fraction of the shorter side, so at rest it does not touch the edges. */
const GLOBE_EXTENT = 0.9;

const baseScale = (projection: GeoProjection, size: { width: number; height: number }, fit?: GlobeFit): number => {
  if (!fit) {
    return (Math.min(size.width, size.height) / 2) * GLOBE_EXTENT;
  }
  const [[x0, y0], [x1, y1]] = geoPath(projection.scale(1).translate([0, 0]).rotate([0, 0, 0])).bounds(SPHERE);
  const ratios = [size.width / (x1 - x0), size.height / (y1 - y0)];
  return fit === 'cover' ? Math.max(...ratios) : Math.min(...ratios);
};

const getProjection = (type: GlobeCanvasProps['projection'] = 'orthographic'): GeoProjection => {
  if (typeof type === 'string') {
    const constructor = projectionMap[type] ?? geoOrthographic;
    return constructor();
  }

  return type ?? geoOrthographic();
};

//
// Root
//

const DEFAULT_ZOOM = 1.5;

type GlobeRootProps = Partial<Pick<GlobeContextType, 'center' | 'zoom' | 'translation' | 'rotation'>> &
  PropsWithChildren;

/**
 * Headless context/state provider for the globe. Renders no DOM; wrap a `Globe.Viewport` to mount
 * the measured container. The current `GlobeController` (built by `Globe.Canvas`) is exposed via
 * this component's `ref`.
 */
const GlobeRoot = forwardRef<GlobeController | null, GlobeRootProps>(
  (
    {
      children,
      center: centerProp,
      zoom: zoomProp = DEFAULT_ZOOM,
      translation: translationProp,
      rotation: rotationProp,
    },
    forwardedRef,
  ) => {
    const [size, setSize] = useState<Size>({ width: 0, height: 0 });
    const [center, setCenter] = Hooks.useControlledState(centerProp);
    const [zoom, setZoom] = Hooks.useControlledState(zoomProp);
    const [translation, setTranslation] = Hooks.useControlledState<Point>(translationProp);
    const [rotation, setRotation] = Hooks.useControlledState<Vector>(rotationProp);

    // The controller is built by Globe.Canvas and registered here; Globe.Root re-exposes it via its
    // ref. Held in state (not a ref) so that when Globe.Canvas registers a new controller, Root
    // re-renders and the imperative handle below updates — re-running consumer effects keyed on the
    // controller (e.g. useDrag/useWheel) once the canvas mounts.
    const [controller, setController] = useState<GlobeController | null>(null);
    const registerController = useCallback((next: GlobeController | null) => setController(next), []);

    // Expose the live controller (or null until Globe.Canvas mounts) via Root's ref.
    useImperativeHandle(forwardedRef, () => controller, [controller]);

    return (
      <GlobeContext.Provider
        value={{
          size,
          center,
          zoom,
          translation,
          rotation,
          setSize,
          setCenter,
          setZoom,
          setTranslation,
          setRotation,
          registerController,
        }}
      >
        {children}
      </GlobeContext.Provider>
    );
  },
);

GlobeRoot.displayName = 'Globe.Root';

//
// Viewport
//

/** Consumer-facing props for `Globe.Viewport` (classNames + children). */
type GlobeViewportProps = Util.ThemedClassName<PropsWithChildren>;

/**
 * Measured container for the globe. Renders the `relative dx-expand` div, observes its size, and
 * publishes measurements to the context so `Globe.Canvas` can size the canvas.
 */
const GlobeViewport = Util.composable<HTMLDivElement>(({ children, ...props }, forwardedRef) => {
  const { setSize } = useGlobeContext();
  const localRef = useRef<HTMLDivElement>(null);
  const composedRef = Hooks.useComposedRefs<HTMLDivElement>(localRef, forwardedRef);
  const { width, height } = useResizeDetector<HTMLDivElement>({ targetRef: localRef });

  useEffect(() => {
    setSize({ width: width ?? 0, height: height ?? 0 });
  }, [width, height, setSize]);

  return (
    <div {...Util.composableProps(props, { classNames: 'relative dx-expand overflow-hidden' })} ref={composedRef}>
      {children}
    </div>
  );
});

GlobeViewport.displayName = 'Globe.Viewport';

//
// Canvas
//

/** How the whole sphere sits in the canvas at zoom 1, as `object-fit` places an image. */
export type GlobeFit = 'contain' | 'cover';

type GlobeCanvasProps = {
  projection?: ProjectionType | GeoProjection;
  /** Unset keeps each projection's own scale: a globe's radius fills the shorter side. */
  fit?: GlobeFit;
  topology?: Topology;
  features?: Features;
  styles?: StyleSet;
};

/**
 * Basic globe renderer. Builds the imperative `GlobeController` and registers it with `Globe.Root`
 * (via `registerController` from context) so consumers reading the controller from Root's ref get
 * the live instance.
 * https://github.com/topojson/world-atlas
 */
const GlobeCanvas = ({ projection: projectionProp, fit, topology, features, styles: stylesProp }: GlobeCanvasProps) => {
  const themeMode = Hooks.useThemeMode();
  const styles = useMemo(() => stylesProp ?? defaultStyles[themeMode], [stylesProp, themeMode]);
  const { size, center, zoom, translation, rotation, setZoom, setTranslation, setRotation, registerController } =
    useGlobeContext();

  const zoomRef = Hooks.useDynamicRef(zoom);

  // Canvas.
  const [canvas, setCanvas] = useState<HTMLCanvasElement>(null);

  // Projection.
  const projection = useMemo(() => getProjection(projectionProp), [projectionProp]);

  // Layers.
  // TODO(burdon): Generate on-the-fly based on what is visible.
  const layers = useMemo(() => {
    return timer(() => createLayers(topology as Topology, features, styles));
  }, [topology, features, styles]);

  // Update rotation when the center changes. Preserve current zoom — callers can set zoom
  // independently via the `zoom` prop or `setZoom` on the controller.
  useEffect(() => {
    if (center) {
      setRotation(positionToRotation(geoToPosition(center)));
    }
  }, [center]);

  // Per-instance flyTo plumbing. d3 named transitions are scoped per DOM
  // element and `d3Selection()` returns the documentElement root, so a
  // shared name would let one globe's flyTo interrupt another's. The
  // useId-scoped name keeps each Globe.Canvas's transition isolated.
  const flyToSelection = useMemo(() => d3Selection(), []);
  const flyToTransitionName = `globe-fly-to-${useId()}`;
  useEffect(
    () => () => {
      flyToSelection.interrupt(flyToTransitionName);
    },
    [flyToSelection, flyToTransitionName],
  );

  // External controller.
  const zooming = useRef(false);
  const controller = useMemo<GlobeController>(() => {
    return {
      canvas,
      projection,
      get zoom() {
        return zoomRef.current;
      },
      translation,
      rotation,
      setZoom: (state) => {
        if (typeof state === 'function') {
          const is = interpolateNumber(zoomRef.current, state(zoomRef.current));
          // Stop easing if already zooming.
          transition()
            .ease(zooming.current ? easeLinear : easeSinOut)
            .duration(200)
            .tween('scale', () => (t) => setZoom(is(t)))
            .on('end', () => {
              zooming.current = false;
            });
        } else {
          setZoom(state);
        }
      },
      setTranslation,
      setRotation,
      flyTo: (target, options = {}) => {
        const { duration = 1_200, msPerRadian = 1_500, tilt = 0, onTick, path = 'arc' } = options;
        const p2 = geoToPosition(target);
        const r1 = projection.rotate() as Vector;
        const r2 = positionToRotation(p2, tilt);

        // Approximate current centre from the inverse of the rotation.
        const p1: [number, number] = [-r1[0], -r1[1]];
        const rotationTween = (path === 'axis' ? createAxisRotationTween : createRotationTween)(
          projection,
          setRotation,
          r1,
          r2,
        );
        const iz = target.zoom !== undefined ? interpolateNumber(zoomRef.current, target.zoom) : undefined;

        flyToSelection.interrupt(flyToTransitionName);
        const tx = flyToSelection.transition(flyToTransitionName).duration(flyDuration(p1, p2, duration, msPerRadian));
        if (onTick) {
          tx.tween('flyToOnTick', () => onTick);
        }
        tx.tween('flyToRotation', () => rotationTween);
        if (iz) {
          tx.tween('flyToZoom', () => (t: number) => setZoom(iz(t)));
        }
        return tx.end();
      },
      cancelFlyTo: () => {
        flyToSelection.interrupt(flyToTransitionName);
      },
    };
    // Keep the controller IDENTITY stable: only rebuild on these mount-stable deps. Deliberately
    // exclude `center`/`translation`/`rotation` — they are read here as closure snapshots, and
    // callers pass them as inline literals (e.g. `rotation={[0, 0, 0]}`), so a fresh reference every
    // render would rebuild the controller, re-fire `registerController`, re-render Root, hand a new
    // controller back through the consumer's `ref={setController}`, and loop forever. `projection`
    // must stay in deps: switching between stories that pass different projection types creates a new
    // instance via useMemo, and any consumer reading controller.projection (e.g. useDrag) would
    // otherwise mutate a dead instance while the canvas renders the new one. The `useControlledState`
    // setters and `zoomRef` are stable, so they need not be listed.
  }, [canvas, projection, flyToSelection, flyToTransitionName]);

  // Register the controller with Globe.Root and clear it on unmount.
  useEffect(() => {
    registerController(controller);
    return () => registerController(null);
  }, [registerController, controller]);

  // https://d3js.org/d3-geo/path#geoPath
  // https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/getContext
  // Keep the context alpha-enabled: when a style set omits `background`, `renderLayers`
  // clears to transparent so the canvas's themed CSS background (below) shows through the
  // area outside the globe — correct in both light and dark mode.
  const generator = useMemo(
    () => canvas && projection && geoPath(projection, canvas.getContext('2d')),
    [canvas, projection],
  );

  // Render on change.
  useEffect(() => {
    if (canvas && projection) {
      timer(() => {
        // https://d3js.org/d3-geo/projection
        projection
          .scale(baseScale(projection, size, fit) * zoom)
          .translate([size.width / 2 + (translation?.x ?? 0), size.height / 2 + (translation?.y ?? 0)])
          .rotate(rotation ?? [0, 0, 0]);

        // Provide a view-center for per-frame culling — only meaningful for
        // projections that present a single visible hemisphere (e.g.
        // orthographic). For Mercator/transverse-mercator the whole sphere
        // is always visible, so we skip culling.
        const isOrthographic = !projectionProp || projectionProp === 'orthographic';
        const [lambda, phi] = (rotation ?? [0, 0, 0]) as Vector;
        const viewCenter: [number, number] | undefined = isOrthographic ? [-lambda, -phi] : undefined;

        renderLayers(generator, layers, zoom, styles, viewCenter);
      });
    }
  }, [generator, size, zoom, translation, rotation, layers, projectionProp, fit]);

  if (!size.width || !size.height) {
    return null;
  }

  return <canvas ref={setCanvas} className='bg-base-surface' width={size.width} height={size.height} />;
};

GlobeCanvas.displayName = 'Globe.Canvas';

//
// Debug
//

const GlobeDebug = ({ position = 'topleft' }: { position?: ControlPosition }) => {
  const { size, zoom, translation, rotation } = useGlobeContext();
  return (
    <div
      className={mx(
        'z-10 absolute w-96 p-2 overflow-hidden border border-green-700 rounded-sm',
        controlPositions[position],
      )}
    >
      <pre className='font-mono text-xs text-green-700'>
        {JSON.stringify({ size, zoom, translation, rotation }, null, 2)}
      </pre>
    </div>
  );
};

//
// Panel
//

const GlobePanel = ({
  position,
  classNames,
  children,
}: Util.ThemedClassName<PropsWithChildren & { position?: ControlPosition }>) => {
  return <div className={mx('z-10 absolute overflow-hidden', controlPositions[position], classNames)}>{children}</div>;
};

//
// Controls
//

const CustomControl = ({ position, children }: PropsWithChildren<{ position: ControlPosition }>) => {
  return <div className={mx('z-10 absolute overflow-hidden', controlPositions[position])}>{children}</div>;
};

type GlobeControlProps = { position?: ControlPosition } & Pick<ControlProps, 'onAction'>;

const GlobeZoom = ({ onAction, position = 'bottomleft', ...props }: GlobeControlProps) => (
  <CustomControl position={position} {...props}>
    <ZoomControls onAction={onAction} />
  </CustomControl>
);

const GlobeAction = ({ onAction, position = 'bottomright', ...props }: GlobeControlProps) => (
  <CustomControl position={position} {...props}>
    <ActionControls onAction={onAction} />
  </CustomControl>
);

//
// Globe
//

export const Globe = {
  Root: GlobeRoot,
  Viewport: GlobeViewport,
  Canvas: GlobeCanvas,
  Zoom: GlobeZoom,
  Action: GlobeAction,
  Debug: GlobeDebug,
  Panel: GlobePanel,
};

export type { GlobeCanvasProps, GlobeRootProps, GlobeViewportProps };
