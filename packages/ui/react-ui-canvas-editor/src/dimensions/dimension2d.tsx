//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';
import React, {
  type ComponentType,
  type PropsWithChildren,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';

import { type ModuleCompiler } from '@dxos/animation';
import {
  type ActiveTool,
  type Camera,
  Canvas,
  type CanvasAtoms,
  type CanvasController,
  CanvasLinkEndMenu,
  type CanvasRootProps,
  type CanvasServices,
  type Capabilities,
  type ConstrainIntent,
  type GeneratorSource,
  type KeyAction,
  type Kinds,
  MARKER_ITEMS,
  type MenuLinkEnd,
  NO_MARKER,
  type NodeRegistry,
  type PartSelection,
  SceneLayer,
  type Tool,
  type ViewPlace,
  chainEdits,
  compositeBounds,
  compositeViews,
  createCanvasAtoms,
  endMarker,
  fromViewportIntent,
  getElement,
  groupIntent2D,
  instanceCounts,
  isAnonymous,
  mergeLayers,
  putLayer,
  removeLayer,
  rootLayoutOf,
  toRenderLists2D,
  toViewportDocument,
  ungroupIntent2D,
  useCanvasDocument,
  useCanvasGesture,
  useCanvasServices,
  viewLayers,
} from '@dxos/react-ui-canvas';
import {
  type Layer,
  type LayoutIntent,
  Marker,
  type Scene,
  type Size,
  type ViewId,
  findLayout,
  isInstanceNode,
  isLink,
  linkMarkers,
} from '@dxos/scene';

import { type ObjectEntry } from '../components/index.ts';
import {
  type Dimension,
  type DimensionCommand,
  type DimensionContext,
  type DimensionInspector,
  type EditorNavigation,
  type EngineEdit,
  type MenuAnchor,
  type MenuLeadSection,
  type ViewState,
  drawnGrid,
  keep,
  useSceneDocument,
  useSceneLook,
  viewAspects,
} from '../editor/index.ts';
import { CameraShare, FOLLOW_GLIDE_MS } from './camera-share.ts';
import { camera2D } from './camera2d.ts';
import { fromTool2D, toolId, toTool2D } from './tools2d.ts';

/** The shortcuts the shared editor's command table handles, which the 2D engine leaves to it. */
const HOST_KEYS: ReadonlySet<KeyAction> = new Set<KeyAction>([
  'copy',
  'cut',
  'paste',
  'duplicate',
  'undo',
  'redo',
  'group',
  'ungroup',
  'bringToFront',
  'sendToBack',
]);

/**
 * Reports an aid the engine's own key toggled to the host's display, since the editor's constrain and the host's saved
 * view read the display; a change the display itself made reports nothing back.
 */
const useAidReport = (aid: Atom.Atom<boolean>, key: 'grid' | 'snap' | 'axes' | 'guides', editing: boolean) => {
  const { display, setDisplay } = useSceneLook('SceneEditor.AidReport');
  const value = useAtomValue(aid);
  const previous = useRef(value);
  useEffect(() => {
    const changed = previous.current !== value;
    previous.current = value;
    changed && editing && value !== (display[key] ?? false) && setDisplay?.({ [key]: value });
  }, [value]);
};

/** Thumbnail box of an object row, in px. */
const sameCamera = (left: Camera, right: Camera) =>
  left.x === right.x && left.y === right.y && left.zoom === right.zoom;

/**
 * Between the engine's camera and the shared one, the scene point at the centre of a view of `size` and its zoom: the
 * same view at any size. The map is its own inverse, so it converts either way.
 */
const recentre = (camera: Camera, size: Size): Camera => ({
  x: size.width / 2 / camera.zoom - camera.x,
  y: size.height / 2 / camera.zoom - camera.y,
  zoom: camera.zoom,
});

const THUMBNAIL = { width: 40, height: 24 };

/** A composite drawn small, read-only, fitted into an object row's thumbnail. */
const ObjectThumbnail = ({ id }: { id: ViewId }) => {
  const { store, nodeRegistry } = useCanvasDocument('SceneEditor.ObjectThumbnail2D');
  const composite = useAtomValue(store.view(id));
  const content = composite && compositeBounds(composite);
  if (!composite || !content) {
    return null;
  }
  const scale = Math.min(THUMBNAIL.width / content.width, THUMBNAIL.height / content.height) * 0.85;
  const x = THUMBNAIL.width / 2 - (content.x + content.width / 2) * scale;
  const y = THUMBNAIL.height / 2 - (content.y + content.height / 2) * scale;
  return (
    <div
      className='absolute pointer-events-none'
      style={{ transform: `translate(${x}px, ${y}px) scale(${scale})`, transformOrigin: '0 0' }}
    >
      <SceneLayer lists={store} scene={composite} registry={nodeRegistry} zoom={scale} depth={1} liveDepth={1} />
    </div>
  );
};

/**
 * `Canvas.Root` props a host sets beyond the editor's, for a 2D canvas it drives itself (a drift across the scene, a view
 * listener, a refit timed to its own reveal, a cap on how far a fit zooms in); they change as the host renders, so they
 * ride a context.
 */
export type Canvas2DHostProps = Pick<
  CanvasRootProps,
  'drift' | 'onViewChange' | 'refitKey' | 'refitDuration' | 'frame' | 'fitZoom' | 'viewScale'
>;

const Canvas2DHostContext = createContext<Canvas2DHostProps>({});

export const Canvas2DHost = Canvas2DHostContext.Provider;

/** What the host gives the 2D dimension: its node types, mode and generators, and how its own kinds are drawn. */
export type Dimension2DOptions = {
  /** The node types the canvas draws (a host's object frames among them); the default set when unset. */
  nodes?: NodeRegistry;
  /** The engine's view state, when the host reads it too (a scorecard over the selection); the editor's own when unset. */
  atoms?: CanvasAtoms;
  /**
   * The engine keeps its own shortcuts, undo, clipboard and context menu, for a host that gives the editor no history or
   * codec (`Editor2D`).
   */
  standalone?: boolean;
  /**
   * A standalone engine still hands its right-click to the editor (`SceneEditor`'s menu atom), so a host part such as
   * `SceneRadialMenu` shows the menu instead of the engine's list.
   */
  hostMenu?: boolean;
  /** The plugin element kinds among `nodes`, whose elements keep their own fields at their top (decision 13). */
  kinds?: Kinds;
  /** The layout's mode, which the editor applies to every write; a refused or rewritten drag is redrawn as stored. */
  constrain?: ConstrainIntent;
  /** What a person may do, within what the mode allows (a generated graph moves its shapes only); all of it when unset. */
  capabilities?: Capabilities;
  generators?: Readonly<Record<string, GeneratorSource>>;
  compileGenerator?: ModuleCompiler;
  createGeneratorWorker?: () => Worker;
  /** How deep frames draw their live contents. */
  liveDepth?: number;
  /** Drawn in scene coordinates over the scene, inside the engine's context (a host's affordances on empty cells, say). */
  Overlay?: ComponentType;
  /**
   * The document as the engine draws it, a hook called on each render (a host's element fields, or runtime ports, where
   * the engine reads them); `kinds`' fields lifted when unset.
   */
  useDrawnDocument?: (document: Scene.SceneDocument) => Scene.SceneDocument;
  /** Each intent the engine writes, lifted back to the stored record's shape before the editor records it. */
  liftIntent?: (intent: LayoutIntent, layout: Scene.LayoutRecord2D) => LayoutIntent;
};

/** Major cells between a picture's content and its edge: enough that no edge or shadow is cut, and no more. */
const PICTURE_MARGIN = 0.25;

const NO_PATH: readonly string[] = [];

/** The context menu's section for what was pressed: a link end's marker, set by the engine the link is drawn by. */
const MenuLead = ({ anchor }: { anchor: MenuAnchor }) => (anchor.end ? <CanvasLinkEndMenu {...anchor.end} /> : null);

const isMarker = Schema.is(Marker);

const useStoredDocument = (document: Scene.SceneDocument) => document;

/** How `kinds` are drawn: each kind's element with its fields where the engine reads them, and lifted back. */
const kindsDrawing = (kinds: Kinds) => ({
  useDrawnDocument: (document: Scene.SceneDocument) => useMemo(() => toViewportDocument(document, kinds), [document]),
  liftIntent: (intent: LayoutIntent, layout: Scene.LayoutRecord2D) => fromViewportIntent(intent, layout, kinds),
});

/**
 * The 2D dimension: react-ui-canvas's engine round the whole editor, its atoms the editor's selection, tool, drill path
 * and camera, and its controller the camera bar's and crumbs' commands, so no state is held twice. The engine sends each
 * edit on release as one intent per changed layout, so the editor records, undoes and shares 2D edits as it does 3D ones.
 */
export const createDimension2D =
  (options: Dimension2DOptions = {}) =>
  ({ registry, document, camera, setMenu }: DimensionContext<Camera>): Dimension => {
    const { atoms } = document;
    const root = rootLayoutOf(registry.get(atoms.document), registry.get(atoms.scene));
    const canvas = options.atoms ?? createCanvasAtoms(root);
    const drawing = options.kinds ? kindsDrawing(options.kinds) : undefined;
    const useDrawnDocument = options.useDrawnDocument ?? drawing?.useDrawnDocument ?? useStoredDocument;
    const liftIntent = options.liftIntent ?? drawing?.liftIntent;
    // The engine's commands while its root is mounted: a handle on them, never a copy of its state.
    const engine: { controller?: CanvasController } = {};
    // The engine's services while mounted, for the commands that read the engine's own state (its undo history).
    const services = keep<CanvasServices | undefined>(undefined);
    const sharing = new CameraShare(camera.share);

    const selection = Atom.keepAlive(
      Atom.writable<readonly string[], readonly string[]>(
        (get) => [...get(canvas.selection)],
        (ctx, ids) => ctx.set(canvas.selection, new Set(ids)),
      ),
    );
    const tool = Atom.keepAlive(
      Atom.writable<ActiveTool, ActiveTool>(
        (get) => fromTool2D(get(canvas.tool)),
        (ctx, next) => ctx.set(canvas.tool, toTool2D(next)),
      ),
    );
    // 2D has no parts: the atom is here for the selection aspect's shape, and nothing sets it.
    const parts = keep<PartSelection | undefined>(undefined);
    // An isolated composite is opened on its own, past the place it was opened from, so a crumb leads back out.
    const path = Atom.keepAlive(
      Atom.make((get) => {
        const isolation = get(canvas.isolation);
        const drilled = isolation ? [...isolation.back.path, isolation.composite] : get(canvas.path);
        return drilled.length > 1 ? drilled : NO_PATH;
      }),
    );
    const zoomable = Atom.keepAlive(
      Atom.make((get) => get(camera.authored) !== undefined && (get(atoms.picture) || get(atoms.host).camera)),
    );
    const percent = Atom.keepAlive(
      Atom.make((get) => {
        const authored = get(camera.authored);
        return authored ? camera2D.percent(get(canvas.camera), authored) : undefined;
      }),
    );
    const move = (command: (controller: CanvasController) => void) =>
      registry.get(zoomable) && engine.controller && command(engine.controller);
    const place = Atom.keepAlive(
      Atom.make((get): ViewPlace => {
        const isolation = get(canvas.isolation);
        return isolation ? { path: get(canvas.path), isolate: isolation.composite } : { path: get(canvas.path) };
      }),
    );
    // The view state over the engine's own atoms, filled as `createViewState`'s is, so the aspects are built the same way.
    const view: ViewState = {
      atoms: { selection, tool, editing: path, parts },
      select: (ids) => registry.set(selection, ids),
      setTool: (next) => registry.set(tool, next),
      open: (next) => engine.controller?.navigation.openView(next.length > 0 ? next : [root], { select: [] }),
      setParts: (next) => registry.set(parts, next),
    };
    const navigation: EditorNavigation = {
      atoms: { path: view.atoms.editing, place, zoomable, percent },
      commands: {
        open: view.open,
        openPlace: (next, select = []) => engine.controller?.navigation.openPlace(next, { animate: false, select }),
        fit: () => move((controller) => controller.navigation.fit()),
        actual: () => move((controller) => controller.navigation.resetZoom()),
        zoomBy: (factor) => move((controller) => controller.navigation.zoomBy(factor)),
      },
    };

    const capable = (key: 'create' | 'delete' | 'layout') =>
      Atom.keepAlive(
        Atom.make((get) => {
          const canvas = get(services);
          return canvas !== undefined && !canvas.readonly && canvas.capabilities[key] === true;
        }),
      );
    const run = (command: (canvas: CanvasServices) => void) => () => {
      const canvas = registry.get(services);
      canvas && command(canvas);
    };
    const canCreate = capable('create');
    const commands: DimensionCommand[] = [
      {
        id: 'layout',
        label: 'Auto layout',
        icon: 'ph--tree-structure--regular',
        enabled: capable('layout'),
        run: run((canvas) => canvas.document.layout()),
      },
      // The engine's debug overlay, for the hosts that draw a canvas on its own (samples, e2e suites).
      ...(options.standalone
        ? [
            {
              id: 'debug',
              label: 'Debug: label every frame with its id, type and geometry',
              icon: 'ph--bug--regular',
              enabled: Atom.make(true),
              pressed: canvas.debug,
              run: run((engine) => engine.controller.tools.toggleDebug()),
            },
          ]
        : []),
    ];

    // A host with no history or codec has the engine's own undo and clipboard behind the shared commands.
    const selected = (needs: (elements: ReturnType<typeof getElement>[], engine: CanvasServices) => boolean) =>
      Atom.keepAlive(
        Atom.make((get) => {
          const engine = get(services);
          const ids = [...get(canvas.selection)];
          if (!engine || engine.readonly || ids.length === 0) {
            return false;
          }
          const scene = get(engine.draw.scene);
          return needs(
            ids.map((id) => getElement(scene, id)),
            engine,
          );
        }),
      );
    const history = (key: 'canUndo' | 'canRedo') =>
      Atom.keepAlive(
        Atom.make((get) => {
          const engine = get(services);
          return engine !== undefined && !engine.readonly && get(engine.document.history)[key];
        }),
      );
    const nodes = (elements: ReturnType<typeof getElement>[]) =>
      elements.flatMap((element) => (element === undefined || isLink(element) ? [] : [element]));
    const editable = (engine: CanvasServices) =>
      engine.capabilities.create === true && engine.capabilities.delete === true;
    const edits: Dimension['edits'] = {
      // The engine's in every host: it knows each type's minimum size and whether it resizes.
      'snap-to-grid': {
        enabled: selected(
          (elements, engine) =>
            engine.capabilities.move === true && elements.some((element) => element && !element.locked),
        ),
        run: run((engine) => engine.document.snapToGrid()),
      },
      ...(options.standalone
        ? ({
            'undo': { enabled: history('canUndo'), run: run((engine) => engine.document.undo()) },
            'redo': { enabled: history('canRedo'), run: run((engine) => engine.document.redo()) },
            'cut': { enabled: selected(() => true), run: run((engine) => engine.controller.editing.cut()) },
            'copy': { enabled: selected(() => true), run: run((engine) => void engine.controller.editing.copy()) },
            'paste': {
              enabled: Atom.keepAlive(Atom.make((get) => get(canvas.clipboard) !== undefined && get(canCreate))),
              run: run((engine) => engine.controller.editing.paste()),
            },
            'duplicate': {
              enabled: selected(() => true),
              // No offset: the engine steps by the major cell its own grid draws, not by the default one.
              run: run((engine) => void engine.controller.document.duplicate(registry.get(canvas.selection))),
            },
            'delete': {
              enabled: selected(() => true),
              run: run((engine) => void engine.controller.selection.delete()),
            },
            // Restacking is an update, which `document.order` refuses without: the command shows what it can do.
            'bring-to-front': {
              enabled: selected((_elements, engine) => engine.capabilities.update === true),
              run: run((engine) => void engine.controller.document.order(registry.get(canvas.selection), 'front')),
            },
            'send-to-back': {
              enabled: selected((_elements, engine) => engine.capabilities.update === true),
              run: run((engine) => void engine.controller.document.order(registry.get(canvas.selection), 'back')),
            },
            // A locked node may not leave its View, so a selection holding one is not grouped.
            'group': {
              enabled: selected((elements, engine) => {
                const shapes = nodes(elements);
                return editable(engine) && shapes.length > 0 && shapes.every((node) => !node.locked);
              }),
              run: run((engine) => void engine.controller.selection.group()),
            },
            'ungroup': {
              enabled: selected((elements, engine) => editable(engine) && nodes(elements).some(isInstanceNode)),
              run: run((engine) => void engine.controller.selection.ungroup()),
            },
          } satisfies Partial<Record<string, EngineEdit>>)
        : {}),
    };

    // The standalone engine keeps its layers and composites itself: no edit of either reaches its host as an intent.
    const engineLayers = Atom.keepAlive(
      Atom.make((get): readonly Layer[] => {
        const engine = get(services);
        return engine ? viewLayers(get(engine.draw.scene)) : [];
      }),
    );
    const engineObjects = Atom.keepAlive(
      Atom.make((get): readonly ObjectEntry[] => {
        const engine = get(services);
        if (!engine) {
          return [];
        }
        const scenes = get(engine.store.views);
        const selected = get(pickedObject);
        const counts = instanceCounts(scenes);
        // The library, and the selected anonymous Object too, so it can be named there and so join the library.
        return compositeViews(scenes)
          .filter((scene) => !isAnonymous(scene) || scene.id === selected)
          .map((scene) => ({
            id: scene.id,
            name: scene.name ?? scene.id,
            instances: counts[scene.id] ?? 0,
            ...(isAnonymous(scene) ? { anonymous: true } : {}),
          }));
      }),
    );
    // The open composite, else the one an instance on the canvas draws.
    const pickedObject: Atom.Atom<string | undefined> = Atom.keepAlive(
      Atom.make((get) => {
        const engine = get(services);
        const isolation = get(canvas.isolation);
        if (!engine || isolation) {
          return isolation?.composite;
        }
        const ids = [...get(canvas.selection)];
        const node = ids.length === 1 ? get(engine.draw.scene).nodes[ids[0] ?? ''] : undefined;
        return node && isInstanceNode(node) ? node.composite : undefined;
      }),
    );
    const inspector: DimensionInspector = {
      activeLayer: canvas.layer,
      thumbnail: (id) => <ObjectThumbnail id={id} />,
      selectionCommands: [
        {
          id: 'new-class',
          label: 'New class from selection',
          icon: 'ph--swatches--regular',
          enabled: selected(
            (elements, engine) =>
              engine.store.styles !== undefined && engine.capabilities.update === true && elements.length === 1,
          ),
          run: run((engine) => void engine.controller.selection.classFrom()),
        },
      ],
      ...(options.standalone
        ? {
            layers: {
              layers: engineLayers,
              write: (next) =>
                run((engine) => {
                  const kept = new Set(next.map((layer) => layer.id));
                  const removed = viewLayers(registry.get(engine.draw.scene)).filter((layer) => !kept.has(layer.id));
                  engine.draw.apply(
                    chainEdits([...next.map(putLayer), ...removed.map((layer) => removeLayer(layer.id))]),
                  );
                })(),
              merge: (ids, into) =>
                run((engine) => {
                  const merge = mergeLayers(registry.get(engine.draw.scene), ids, into);
                  merge && engine.draw.apply(merge);
                })(),
            },
            objects: {
              objects: engineObjects,
              selected: pickedObject,
              select: (id) => run((engine) => engine.controller.navigation.isolate(id))(),
              rename: (id, name) => run((engine) => engine.objectActions.rename(id, name))(),
              duplicate: (id) => run((engine) => engine.objectActions.duplicate(id))(),
              place: (id) => run((engine) => engine.objectActions.place(id))(),
              remove: (id, instances) => run((engine) => engine.objectActions.remove(id, instances))(),
            },
          }
        : {}),
    };

    const onIntent = (layout: string, intent: LayoutIntent) => {
      // A layout the write creates (a new portal's scene) has no stored elements to keep values from.
      const record = findLayout(registry.get(atoms.document), layout) ?? { id: layout, dim: '2d', elements: {} };
      document.commands.intent(layout, liftIntent && record.dim === '2d' ? liftIntent(intent, record) : intent);
    };
    // The engine restores only the camera it opened with; a picture opens fitted, under its own zoom bar.
    const initialCamera = registry.get(atoms.picture) ? undefined : registry.get(camera.host);
    /** `MenuLead`'s marker choice as data, read from the mounted engine when the menu opens. */
    const menuLead = (anchor: MenuAnchor): MenuLeadSection | undefined => {
      const canvasServices = registry.get(services);
      const pressed = anchor.end;
      const link = pressed && canvasServices && registry.get(canvasServices.draw.scene).links[pressed.link];
      if (!pressed || !canvasServices || !link) {
        return undefined;
      }
      const marker = endMarker(linkMarkers(link), pressed.end) ?? NO_MARKER;
      const disabled = !canvasServices.capabilities.update || link.locked === true;
      return {
        label: pressed.end === 'source' ? 'Start' : 'End',
        icon: MARKER_ITEMS.find((item) => item.value === marker)?.icon,
        items: MARKER_ITEMS.map((item) => ({
          id: `end-${item.value}`,
          label: item.label,
          icon: item.icon,
          checked: item.value === marker,
          disabled,
          run: () =>
            canvasServices.controller.document.setEndMarker(
              pressed.link,
              pressed.end,
              isMarker(item.value) ? item.value : undefined,
            ),
        })),
      };
    };
    const onContextMenu = (at: { x: number; y: number }, kind: 'element' | 'canvas', end?: MenuLinkEnd) =>
      setMenu({ at, kind, ...(end ? { end } : {}) });

    /** Binds the engine's controller to the editor's commands while the root is mounted. */
    const Bind = () => {
      const canvasServices = useCanvasServices('SceneEditor.Root2D');
      const { controller } = canvasServices;
      useLayoutEffect(() => {
        engine.controller = controller;
        return () => {
          engine.controller === controller && (engine.controller = undefined);
        };
      }, [controller]);
      useLayoutEffect(() => {
        registry.set(services, canvasServices);
        return () => {
          registry.get(services) === canvasServices && registry.set(services, undefined);
        };
      }, [canvasServices]);
      return null;
    };

    /** Shares this view as it moves, a view that opened fitted included, and glides to a followed peer's as it changes. */
    const Share = () => {
      // The compiler moves a closure over the factory's values to module scope, out of their reach; this renders nothing.
      'use no memo';
      const { viewport, measured } = useCanvasGesture('SceneEditor.Root2D');
      const shown = useAtomValue(canvas.camera);
      const shared = useAtomValue(camera.shared);
      useEffect(() => () => sharing.dispose(), []);
      useEffect(() => {
        if (measured && shared && sharing.follow(shared)) {
          engine.controller?.navigation.moveTo(recentre(shared, viewport), FOLLOW_GLIDE_MS);
        }
      }, [measured, shared]);
      // Before the move below, so the resize's own shift is not shared.
      useEffect(() => {
        const followed = measured ? sharing.refollow() : undefined;
        followed && engine.controller?.navigation.moveTo(recentre(followed, viewport), 0);
      }, [measured, viewport]);
      useEffect(() => {
        measured && sharing.moved(recentre(shown, viewport));
      }, [measured, shown, viewport]);
      return null;
    };

    const Root: Dimension['Root'] = ({ Frame, children }) => {
      const { display, options: look } = useSceneLook('SceneEditor.Root2D');
      const { config } = useSceneDocument('SceneEditor.Root2D');
      // A profile's rail leaves tools out, and their keys must not pick them either.
      const allowTool = useMemo(() => {
        const ids = new Set(config.tools.map(({ id }) => id));
        return (tool: Tool) => ids.has(toolId(tool));
      }, [config.tools]);
      const drawn = useDrawnDocument(useAtomValue(atoms.shown));
      const scene = useAtomValue(atoms.scene);
      const open = useAtomValue(atoms.layout);
      // The open layout's grid pitch, which snapping, nudging and the grid drawn all derive from.
      const openLayout = open === undefined ? undefined : findLayout(drawn, open);
      const grid = openLayout?.dim === '2d' ? openLayout.grid : undefined;
      const readonly = useAtomValue(atoms.readonly);
      const picture = useAtomValue(atoms.picture);
      const offers = useAtomValue(atoms.host);
      const host = useContext(Canvas2DHostContext);
      const editing = !picture;
      // The aids are the host's display, which the engine keeps as atoms its own keys toggle too.
      useEffect(() => registry.set(canvas.grid, editing && display.grid), [editing, display.grid]);
      useEffect(() => registry.set(canvas.snap, editing && display.snap), [editing, display.snap]);
      useEffect(() => registry.set(canvas.axes, editing && (display.axes ?? false)), [editing, display.axes]);
      useEffect(() => registry.set(canvas.guides, editing && (display.guides ?? false)), [editing, display.guides]);
      useAidReport(canvas.grid, 'grid', editing);
      useAidReport(canvas.snap, 'snap', editing);
      useAidReport(canvas.axes, 'axes', editing);
      useAidReport(canvas.guides, 'guides', editing);
      // A host camera that changes while open (a followed session's) moves the engine's, unless it is the echo of one
      // the engine reported; the camera it opened with is `initialCamera`.
      const hostCamera = useAtomValue(camera.host);
      const openedCamera = useRef(hostCamera);
      const reportedCamera = useRef<Camera>(undefined);
      const report = useMemo(
        () =>
          editing && offers.camera
            ? (next: Camera) => {
                reportedCamera.current = next;
                camera.report(next);
              }
            : undefined,
        [editing, offers.camera],
      );
      useEffect(() => {
        if (!editing || !hostCamera || hostCamera === openedCamera.current) {
          return;
        }
        const seen = [reportedCamera.current, registry.get(canvas.camera)];
        if (!seen.some((other) => other && sameCamera(other, hostCamera))) {
          registry.set(canvas.camera, hostCamera);
        }
      }, [editing, hostCamera]);
      return (
        <Canvas.Root
          document={drawn}
          scene={scene}
          constrain={options.constrain}
          onIntent={onIntent}
          onModelIntent={offers.model ? document.commands.modelIntent : undefined}
          onTransaction={document.commands.transaction}
          atoms={canvas}
          grid={grid}
          nodes={options.nodes}
          capabilities={options.capabilities}
          theme={display.theme}
          backgroundGrid={editing ? drawnGrid(look, display) : 'none'}
          readonly={readonly}
          wheelFocusRequired={picture}
          transparent={picture}
          margin={picture ? PICTURE_MARGIN : undefined}
          initialCamera={initialCamera}
          onCameraChange={report}
          hostKeys={options.standalone ? undefined : HOST_KEYS}
          allowTool={allowTool}
          onContextMenu={picture || (options.standalone && !options.hostMenu) ? undefined : onContextMenu}
          shell={Frame}
          generators={options.generators}
          compileGenerator={options.compileGenerator}
          createGeneratorWorker={options.createGeneratorWorker}
          {...host}
        >
          <Bind />
          <Share />
          {children}
        </Canvas.Root>
      );
    };
    Root.displayName = 'SceneEditor.Root2D';

    const { Overlay } = options;
    const Viewport = ({ children }: PropsWithChildren) => (
      <>
        <Canvas.Viewport liveDepth={options.liveDepth} overlay={Overlay ? <Overlay /> : undefined} />
        {children}
      </>
    );
    Viewport.displayName = 'SceneEditor.Viewport2D';

    return {
      navigation,
      ...viewAspects(view),
      Root,
      Viewport,
      shortcuts: !options.standalone,
      commands,
      edits,
      // A group stands over its members' bounds and they follow its frame, as the engine draws one.
      grouping: {
        group: ({ document, model, layout, selection, id }) => {
          const list = toRenderLists2D(document).lists.find((candidate) => candidate.id === layout);
          return list && groupIntent2D(list, selection, model, { id, parts: `${layout}/${id}` });
        },
        ungroup: ({ document, model, layout, id }) => {
          const lists = Object.fromEntries(toRenderLists2D(document).lists.map((list) => [list.id, list]));
          return ungroupIntent2D(lists, layout, id, model) ?? { kind: 'ungroup', model, layout, id };
        },
      },
      inspector,
      MenuLead,
      menuLead,
      aids: {
        snap: canvas.snap,
        guides: canvas.guides,
        axes: canvas.axes,
        lattice: Atom.keepAlive(Atom.make((get) => get(services)?.draw.lattice !== undefined)),
      },
    };
  };
