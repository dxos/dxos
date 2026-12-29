//
// Copyright 2026 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import {
  type Bounds,
  type ElementId,
  type LinkId,
  type Marker,
  type Node,
  type NodeId,
  type Point,
  type Scene,
  type Size,
  type StyleClass,
  type ViewId,
  isInstanceNode,
  isLink,
  isViewNode,
  linkMarkers,
} from '@dxos/scene';

import {
  type BackgroundGrid,
  type Camera,
  type Capabilities,
  type NodeRegistry,
  type RenderList2D,
  type RenderLists2D,
  type Tool,
  getElement,
  nodeDef,
  pruneOrphaned,
} from '../model/index.ts';
import {
  type CameraPath,
  DRILL_ANIMATION_MS,
  EMPTY_FRAME,
  NOMINAL_ZOOM,
  type SceneEdit,
  activeLayer,
  between,
  chainEdits,
  childFrame,
  classedLink,
  classedNode,
  clipboardBounds,
  compositeBounds,
  compositeViews,
  contentBounds,
  copySelection,
  createId,
  deleteElements,
  duplicateSelection,
  enterPortal,
  exitPortal,
  fitBounds,
  fitFrame,
  nodeBounds,
  orderToEnd,
  pastedRecords,
  pasteFragment,
  promotedBy,
  reorderElement,
  restackZ,
  topOfView,
  unionBounds,
  updateElement,
  withEndMarker,
  zoomAt,
} from '../utils/index.ts';
import { groupIntent2D, listsAfterIntent, ungroupIntent2D } from '../viewport2d/index.ts';
import { type CanvasAtoms, type HistoryEntry, type LinkEnd } from './atoms.ts';
import { type DrawState, drawStateVersions } from './draw-state.ts';
import { type DrawScene, readonlyCapabilities } from './draw.ts';
import { type CanvasHistory, createCommitter } from './history.ts';

/** The grid a paste steps along and snaps to, which depends on the zoom. */
export type ControllerGrid = { major: number; snap: (value: number) => number };

/** How the view moves its camera; without one the camera jumps, as nothing animates it. */
export type CameraMotion = {
  /** Animates to `target`, calling `done` when the last frame lands; `duration` fixes its length in ms, `path` its way. */
  animateTo: (target: Camera, done?: () => void, duration?: number, path?: CameraPath) => void;
  /** Where the camera is headed: an animation's target while one is in flight, else the camera itself. */
  target: () => Camera;
  /** The portal a drill-in is zooming into, while it is. */
  setOpening: (id: ElementId | undefined) => void;
  /** Stops a move under way without calling its `done`, so a camera set directly is not overtaken by it. */
  cancel?: () => void;
};

/** What the view does around a camera move: it owns fit mode and whether the user has taken the camera over. */
export type ViewFit = {
  /** Enters fit mode and gives the view's size as it is now, which a size it observed a frame ago may not be. */
  enterFit: () => Size | undefined;
  /** The view's size as it is now. */
  measure?: () => Size | undefined;
  exitFit: () => void;
  /** The user took the camera over, so the view stops fitting itself as it settles. */
  takeOver: () => void;
};

/** The host's handlers for the look; a command whose handler is absent does nothing, as the host owns the value. */
export type LookHandlers = {
  onThemeChange?: (theme: string | undefined) => void;
  onBackgroundGridChange?: (grid: BackgroundGrid | undefined) => void;
};

export type CanvasControllerOptions = {
  registry: Registry.AtomRegistry;
  atoms: CanvasAtoms;
  store: DrawState;
  /** The open View's draw scene, read when a command runs: it changes as the View changes. */
  draw: () => DrawScene;
  /** The node types, for how a portal opens. */
  nodeRegistry: () => NodeRegistry;
  /** Read when a command runs: the host may toggle it. */
  readonly: () => boolean;
  grid: () => ControllerGrid;
  /** The view's size in screen px. */
  viewport: () => Size;
  /** Least gap between a fitted frame and each viewport edge, in scene units. */
  inset: () => number;
  /** How the Views a scene places scale their scenes into their frames, by that scene; `fit` when unset. */
  viewScale?: () => (container: ViewId) => Scene.ViewScale;
  /** What Fit frames instead of the scene's shapes, when the host gives one. */
  frame?: () => Bounds | undefined;
  camera?: () => CameraMotion;
  fit?: () => ViewFit;
  look?: () => LookHandlers;
  /** Runs each edit as one undo step; without one, edits are applied and nothing is recorded. */
  history?: () => Pick<CanvasHistory, 'commit'>;
  /** Fresh ids; injectable so tests are deterministic. */
  createId?: (prefix: string) => string;
};

/** Where the camera is and which View is open (DESIGN.md §13.1, the Navigation aspect). */
export type NavigationCommands = {
  /** Opens a node: an instance's composite in isolation, a frame's scene by drilling in, or the host's own view of it. */
  drillIn: (node: Node, animate?: boolean) => void;
  /** Backs out `levels` scenes, each through the frame it was entered with. */
  drillOut: (levels?: number, animate?: boolean) => boolean;
  /** Backs out a level: out of isolation first. False when there is nothing it can back out of. */
  back: () => boolean;
  goHistory: (offset: number) => void;
  /**
   * Opens the View at `path` (root first) from wherever the view is: out to the shared ancestor, then in through each
   * frame, animating only the last step; then selects `select` there. A path the canvas cannot reach stops where it can.
   */
  openView: (path: readonly ViewId[], options?: { animate?: boolean; select?: Iterable<ElementId> }) => void;
  /**
   * Opens `path` as `openView` does or, with `isolate`, inside that Object opened on its own (`path` then starts with the
   * Object); then selects `select` there.
   */
  openPlace: (
    place: { path: readonly ViewId[]; isolate?: ViewId },
    options?: { animate?: boolean; select?: Iterable<ElementId> },
  ) => void;
  /** Opens the breadcrumb at `index`; in isolation the first leads back out. */
  openPath: (index: number) => void;
  /** Opens a composite on its own: its definition scene, fitted, on a plain background; Escape returns. */
  isolate: (composite: ViewId) => void;
  exitIsolation: () => void;
  /** Enters an Instance to edit its parts where they are drawn, the rest of the scene faded; Escape leaves. */
  enter: (instance: Node) => void;
  exitInside: () => void;
  /** Frames the scene and keeps it framed (fit mode) until the user pans or zooms. */
  fit: () => void;
  /** Frames the selected nodes, leaving fit mode. */
  fitSelection: () => void;
  /**
   * Frames the given nodes of the open scene, leaving fit mode; a drawing that is only read has no selection to frame.
   * `path` is the way the camera goes there, an arc unless given.
   */
  fitNodes: (ids: Iterable<ElementId>, options?: { path?: CameraPath }) => void;
  /** Zooms about the view's centre from where the camera is headed, so quick clicks compound rather than jump. */
  zoomTo: (zoom: number) => void;
  zoomBy: (factor: number) => void;
  /** Back to true size about the view's centre, from where the camera is now. */
  resetZoom: () => void;
  /** Glides to `camera` over `duration` ms, leaving fit mode, as a followed peer's view moves this one. */
  moveTo: (camera: Camera, duration: number) => void;
  /** A child scene's frame inside its portal, as drilling in maps it. */
  childFrame: (portal: Node, child: RenderList2D) => Bounds;
  /** The frame of the scene at the head of `path`: once entered through a portal, the one it arrived with. */
  frame: (path: ViewId[], scene: RenderList2D) => Bounds;
};

/** Theme and background (DESIGN.md §13.1, the Look aspect). */
export type LookCommands = {
  /** Picks the drawing's theme, or `undefined` for the default. */
  setTheme: (theme: string | undefined) => void;
  /** Picks the background's grid, or `undefined` for the background's own. */
  setBackgroundGrid: (grid: BackgroundGrid | undefined) => void;
};

/** What is selected (DESIGN.md §13.1, the Selection aspect). */
export type SelectionCommands = {
  select: (ids: Iterable<ElementId>) => void;
  clear: () => void;
  /**
   * Deletes the selection, and the records it leaves nothing pointing at (a View, an anonymous Object), in one undo
   * step; false when there was nothing to delete or deleting is not allowed.
   */
  delete: () => boolean;
  /** Groups the selection as an anonymous Object, replaced by one Instance of it; returns the Instance's id. */
  group: () => ElementId | undefined;
  /**
   * Replaces each selected Instance with its Object's contents, drawn where it drew them, and selects them; an
   * anonymous Object's definition goes with its Instance. Returns the new nodes' ids.
   */
  ungroup: () => ElementId[];
  /** A new style class with the one selected element's look, which the element then follows. */
  classFrom: () => string | undefined;
};

/** The edit helpers on the open View's document (DESIGN.md §13.1, the Document aspect). */
export type DocumentEditCommands = {
  /**
   * Moves `element` just before or after its sibling `target` in the drawing order of `container`, which must be the
   * open View, as one edit (one undo step); false when nothing moved.
   */
  restack: (container: ViewId, element: ElementId, target: ElementId, position: 'before' | 'after') => boolean;
  /**
   * Lifts `ids` above every other element of the open View, or drops them below it, keeping their order among
   * themselves (nodes among nodes, links among links), as one edit; false when nothing moved.
   */
  order: (ids: Iterable<ElementId>, place: 'front' | 'back') => boolean;
  /**
   * Drops a copy of the nodes `ids` and the links between them `delta` away, as one undo step, and selects it; an
   * anonymous Object placed again this way joins the library. False when nothing was copied.
   */
  /** Copies `ids` one step aside; without a `delta`, by the drawn major cell, as the duplicate shortcut does. */
  duplicate: (ids: Iterable<ElementId>, delta?: Point) => boolean;
  /**
   * Sets the marker a link of the open View draws at one end (none where `marker` is undefined), as one edit, and
   * remembers the link's markers for the next link drawn; false when the link is not there or cannot be changed.
   */
  setEndMarker: (link: LinkId, end: LinkEnd, marker: Marker | undefined) => boolean;
};

/** Text editing and the clipboard (DESIGN.md §13.1, the Editing aspect). */
export type EditingCommands = {
  /** Whether anything was copied: a cut only deletes once the fragment is safely in the clipboard. */
  copy: () => boolean;
  cut: () => void;
  /** Pastes one grid step further each time, or with the fragment's top-left at `at` when given. */
  paste: (at?: Point) => void;
};

/** The active tool and the grid aids (DESIGN.md §13.1, the Tools aspect). */
export type ToolsCommands = {
  /** A creation tool clears the selection, whose outline would only sit over the drawing; a link tool sets the type. */
  setTool: (tool: Tool) => void;
  /** The background grid drawn; a host that owns the display takes the change from the atom. */
  toggleGrid: () => void;
  toggleSnap: () => void;
  toggleGuides: () => void;
  toggleAxes: () => void;
  toggleDebug: () => void;
};

/** Navigation across more levels than this cuts to its target rather than zooming through each one. */
const MAX_ZOOM_LEVELS = 2;

/**
 * The canvas's commands, organised by aspect. Each reads the state it needs from the registry when it runs, so the
 * controller is created once per canvas and its identity never changes with the state (DESIGN.md §13).
 */
export type CanvasController = {
  document: DocumentEditCommands;
  navigation: NavigationCommands;
  look: LookCommands;
  selection: SelectionCommands;
  editing: EditingCommands;
  tools: ToolsCommands;
};

export const createCanvasController = ({
  registry,
  atoms,
  store,
  draw,
  nodeRegistry,
  readonly,
  grid,
  viewport,
  inset,
  viewScale,
  frame,
  camera: cameraMotion,
  fit: viewFit,
  look: lookHandlers,
  history: historyOption,
  createId: newId = createId,
}: CanvasControllerOptions): CanvasController => {
  const unrecorded = createCommitter(
    {
      store: drawStateVersions(registry, store),
      context: () => ({ path: [], selection: [] }),
    },
    () => {},
  );
  const commit: CanvasHistory['commit'] = (change, options) =>
    (historyOption?.().commit ?? unrecorded)(change, options);
  // A read-only canvas edits nothing whatever its layout allows, as `CanvasRoot` gates its own controls.
  const capabilities = (): Capabilities => (readonly() ? readonlyCapabilities : draw().capabilities);
  const currentScene = () => registry.get(draw().scene);
  const currentView = (): ViewId | undefined => registry.get(atoms.path).at(-1);

  const select = (ids: Iterable<ElementId>) => {
    registry.set(atoms.selection, new Set(readonly() ? [] : ids));
    registry.set(atoms.point, undefined);
  };

  /** The Views kept with no node opening them: the drawing's root. */
  const roots = (): ViewId[] => {
    const path = registry.get(atoms.isolation)?.back.path ?? registry.get(atoms.path);
    return path.slice(0, 1);
  };

  /**
   * Applies `edit` through `target` with `records`' change to the store's records, then deletes the records it leaves
   * nothing pointing at (VIEWS.md §7.4), all as one undo step; false when the edit changed nothing, which leaves the
   * records as they were.
   */
  const applyWithRecords = (
    target: DrawScene,
    edit: SceneEdit,
    records: (views: RenderLists2D) => RenderLists2D = (views) => views,
  ): boolean =>
    commit(() => {
      const before = registry.get(store.views);
      if (!commit(() => target.apply(edit))) {
        return;
      }
      const after = registry.get(store.views);
      const edited = records(after);
      const next = pruneOrphaned(before, edited, roots());
      if (next !== after) {
        registry.set(store.views, next);
      }
    });

  const selection: SelectionCommands = {
    select,
    clear: () => select([]),
    delete: () => {
      const ids = [...registry.get(atoms.selection)];
      if (ids.length === 0 || !capabilities().delete) {
        return false;
      }
      applyWithRecords(draw(), deleteElements(ids));
      select([]);
      return true;
    },
    group: () => {
      if (!capabilities().create || !capabilities().delete) {
        return undefined;
      }
      const base = draw();
      const current = registry.get(base.scene);
      const views = registry.get(store.views);
      const instanceId = newId('instance');
      const names = {
        id: instanceId,
        parts: newId('object'),
        name: `Group ${compositeViews(views).length + 1}`,
        layer: activeLayer(current, registry.get(atoms.layer)),
      };
      // The model makes the group, as it does in every editor; these lists are the document it makes it in.
      const next = listsAfterIntent({ ...views, [current.id]: current }, roots()[0] ?? current.id, (model) =>
        groupIntent2D(current, registry.get(atoms.selection), model, names),
      );
      const grouped = next?.[current.id];
      const composite = next?.[names.parts];
      if (!grouped || !composite) {
        return undefined;
      }
      applyWithRecords(
        base,
        () => grouped,
        (after) => ({ ...after, [composite.id]: composite }),
      );
      // The edit may drop the Instance, which leaves the definition an orphan, already gone.
      if (!registry.get(base.scene).nodes[instanceId]) {
        return undefined;
      }
      select([instanceId]);
      return instanceId;
    },
    ungroup: () => {
      if (!capabilities().create || !capabilities().delete) {
        return [];
      }
      const base = draw();
      const current = registry.get(base.scene);
      const root = roots()[0] ?? current.id;
      // Each Instance is taken apart in the lists the ones before it left, so their new nodes stack in order.
      let lists: RenderLists2D = { ...registry.get(store.views), [current.id]: current };
      const created: NodeId[] = [];
      for (const id of registry.get(atoms.selection)) {
        const instance = lists[current.id]?.nodes[id];
        const composite = instance && isInstanceNode(instance) ? lists[instance.composite] : undefined;
        if (!composite) {
          continue;
        }
        // Fresh ids, since a definition that stays keeps its own.
        const nodes = Object.keys(composite.nodes).map((key): [string, string] => [key, newId('node')]);
        const links = Object.keys(composite.links).map((key): [string, string] => [key, newId('link')]);
        const from = lists;
        const next = listsAfterIntent(from, root, (model) =>
          ungroupIntent2D(from, current.id, id, model, Object.fromEntries([...nodes, ...links])),
        );
        if (next) {
          lists = next;
          created.push(...nodes.map(([, created]) => created));
        }
      }
      const ungrouped = lists[current.id];
      if (created.length === 0 || !ungrouped || !applyWithRecords(base, () => ungrouped)) {
        return [];
      }
      select(created);
      return created;
    },
    classFrom: () => {
      const [only, ...rest] = registry.get(atoms.selection);
      const element = only !== undefined && rest.length === 0 ? getElement(currentScene(), only) : undefined;
      if (!store.styles || !element || !capabilities().update) {
        return undefined;
      }
      const styleMap = registry.get(store.styles);
      const id = newId('class');
      const name = `Class ${Object.keys(styleMap).length + 1}`;
      const look = isLink(element)
        ? classedLink(element, styleMap).overrides
        : classedNode(element, styleMap).overrides;
      const styleClass: StyleClass = { id, name, ...(look ? { style: look } : {}) };
      registry.set(store.styles, { ...styleMap, [id]: styleClass });
      draw().apply(updateElement(element.id, { style: id, overrides: undefined }));
      return id;
    },
  };

  const copy = () => {
    const fragment = copySelection(currentScene(), registry.get(atoms.selection), registry.get(store.views));
    if (fragment) {
      registry.set(atoms.clipboard, fragment);
    }
    return fragment !== undefined;
  };

  const editing: EditingCommands = {
    copy,
    cut: () => {
      if (!capabilities().delete || !copy()) {
        return;
      }
      applyWithRecords(draw(), deleteElements([...registry.get(atoms.selection)]));
      select([]);
    },
    paste: (at) => {
      const fragment = registry.get(atoms.clipboard);
      if (!fragment || !capabilities().create) {
        return;
      }
      const scene = currentScene();
      const { major, snap } = grid();
      const bounds = clipboardBounds(fragment);
      const step = major * (fragment.pasted + 1);
      const offset = at && bounds ? { x: snap(at.x) - bounds.x, y: snap(at.y) - bounds.y } : { x: step, y: step };
      // One cursor for both kinds, so every pasted element lands above the view and above the one pasted before it.
      let z = topOfView(scene);
      const next = () => (z = between(z, undefined));
      const { edit, ids } = pasteFragment({
        clipboard: fragment,
        offset,
        createId: newId,
        nodeZ: next,
        linkZ: next,
        layer: activeLayer(scene, registry.get(atoms.layer)),
      });
      const records = pastedRecords(registry.get(store.views), fragment);
      applyWithRecords(draw(), edit, (views) => (Object.keys(records).length > 0 ? { ...views, ...records } : views));
      registry.set(atoms.clipboard, { ...fragment, pasted: at ? fragment.pasted : fragment.pasted + 1 });
      select(ids);
    },
  };

  const toggle = (atom: Atom.Writable<boolean>) => () => registry.set(atom, !registry.get(atom));
  const tools: ToolsCommands = {
    setTool: (tool) => {
      registry.set(atoms.tool, tool);
      if (tool.kind === 'link') {
        registry.set(atoms.linkPath, tool.path);
      }
      if (tool.kind === 'node' || tool.kind === 'link') {
        select([]);
      }
    },
    toggleGrid: toggle(atoms.grid),
    toggleSnap: toggle(atoms.snap),
    toggleGuides: toggle(atoms.guides),
    toggleAxes: toggle(atoms.axes),
    toggleDebug: toggle(atoms.debug),
  };

  const setCamera = (next: Camera) => registry.set(atoms.camera, next);
  const jump: CameraMotion = {
    animateTo: (target, done) => {
      setCamera(target);
      done?.();
    },
    target: () => registry.get(atoms.camera),
    setOpening: () => {},
  };
  const camera = () => cameraMotion?.() ?? jump;
  const noFit: ViewFit = { enterFit: () => undefined, exitFit: () => {}, takeOver: () => {} };
  const fitMode = () => viewFit?.() ?? noFit;
  const centre = () => ({ x: viewport().width / 2, y: viewport().height / 2 });
  // A portal's frame follows the scene that places it, which is the open one unless `container` names another.
  const frameIn = (portal: Node, child: RenderList2D, container = registry.get(atoms.path).at(-1)) =>
    childFrame(portal, child, viewport(), container === undefined ? 'fit' : viewScale?.()(container));

  const portalTo = (parentId: ViewId | undefined, childId: ViewId): Node | undefined => {
    const parent = parentId ? registry.get(store.views)[parentId] : undefined;
    return parent ? Object.values(parent.nodes).find((node) => isViewNode(node) && node.scene === childId) : undefined;
  };
  const frameOf = (path: ViewId[], current: RenderList2D): Bounds => {
    const portal = portalTo(path[path.length - 2], current.id);
    return portal ? frameIn(portal, current, path[path.length - 2]) : (contentBounds(current) ?? EMPTY_FRAME);
  };
  // A scene entered through a portal keeps the frame it arrived with. Deriving it from the content on every edit moves
  // the child under the user as they work, and maps a drill-out differently from the drill-in that opened it; the root
  // has no portal to sit in, so its bounds stay derived. Kept for every level of the path, so drilling back out of a
  // nested frame finds each parent as it was entered.
  const frames = new Map<string, Bounds>();

  const pushHistory = (entry: HistoryEntry) => {
    const history = registry.get(atoms.history);
    const entries = [...history.entries.slice(0, history.index + 1), entry];
    registry.set(atoms.history, { entries, index: entries.length - 1 });
  };

  const drillInto = (portal: Node, animate = true) => {
    const open = nodeDef(nodeRegistry(), portal)?.hostOpen?.(portal);
    if (open) {
      open();
      return;
    }
    const child = isViewNode(portal) ? registry.get(store.views)[portal.scene] : undefined;
    if (!child) {
      return;
    }
    fitMode().takeOver();
    // The zoom is into the child, so the portal's selection outline and ports go before it starts.
    select([]);
    registry.set(atoms.hover, undefined);
    registry.set(atoms.editing, undefined);
    const childBounds = frameIn(portal, child);
    const swap = (next: Camera) => {
      const entered = enterPortal(next, portal, childBounds);
      const path = [...registry.get(atoms.path), child.id];
      // The frame the camera was mapped through, so drilling back out reverses it even if the scale changed meanwhile.
      frames.set(path.join(' '), childBounds);
      registry.set(atoms.path, path);
      setCamera(entered);
      camera().setOpening(undefined);
      pushHistory({ path: registry.get(atoms.path), camera: entered });
    };
    if (animate) {
      // Land the child where fitting it would, margin and all, but never past 1:1, so its text lands at its natural
      // size rather than magnified to fill the view. Expressed in the child's own space and mapped back out, so the
      // zoom ends exactly where the swap puts the camera. An empty child lands where Fit puts it (the origin at 1:1),
      // which its viewport-sized frame fills exactly, so fit mode has nothing left to animate once the scenes swap.
      const target = exitPortal(fitBounds(fitFrame(child), viewport(), inset(), NOMINAL_ZOOM), portal, childBounds);
      camera().animateTo(target, () => swap(target), DRILL_ANIMATION_MS);
      camera().setOpening(portal.id);
    } else {
      swap(registry.get(atoms.camera));
    }
  };

  const drillOut = (levels = 1, animate = true): boolean => {
    const current = registry.get(atoms.path);
    if (current.length < 2 || levels < 1) {
      return false;
    }
    const scenes = registry.get(store.views);
    let next = current;
    let exited = registry.get(atoms.camera);
    for (let level = 0; level < levels && next.length > 1; level++) {
      const child = scenes[next[next.length - 1]];
      const portal = child && portalTo(next[next.length - 2], child.id);
      if (!child || !portal) {
        break;
      }
      // The level being left exits through the frame it was entered with, so the camera lands where the drill-in took
      // it from however the child was edited in between.
      exited = exitPortal(exited, portal, frames.get(next.join(' ')) ?? frameIn(portal, child, next[next.length - 2]));
      next = next.slice(0, -1);
    }
    if (next === current) {
      return false;
    }
    registry.set(atoms.path, next);
    select([]);
    setCamera(exited);
    const parent = scenes[next[next.length - 1]];
    if (animate && parent) {
      camera().animateTo(fitBounds(fitFrame(parent), viewport(), inset(), NOMINAL_ZOOM), undefined, DRILL_ANIMATION_MS);
    }
    pushHistory({ path: next, camera: exited });
    return true;
  };

  const isolate = (composite: ViewId) => {
    const definition = registry.get(store.views)[composite];
    if (!definition) {
      return;
    }
    const back = registry.get(atoms.isolation)?.back ?? {
      path: registry.get(atoms.path),
      camera: registry.get(atoms.camera),
    };
    registry.set(atoms.isolation, { composite, back });
    fitMode().exitFit();
    select([]);
    registry.set(atoms.path, [composite]);
    const content = compositeBounds(definition);
    if (content) {
      setCamera(fitBounds(content, viewport(), inset(), NOMINAL_ZOOM));
    }
  };

  /**
   * Enters an Object in place: its parts become what the editor acts on, the drawing around them is faded and locked,
   * and the camera does not move — the Object is edited where it stands rather than opened somewhere else.
   */
  const enter = (instance: Node) => {
    if (!isInstanceNode(instance) || !registry.get(store.views)[instance.composite]) {
      return;
    }
    select([]);
    registry.set(atoms.inside, { instance: instance.id, composite: instance.composite });
  };

  const exitInside = () => {
    if (!registry.get(atoms.inside)) {
      return;
    }
    const { instance } = registry.get(atoms.inside)!;
    registry.set(atoms.inside, undefined);
    select([instance]);
  };

  const exitIsolation = () => {
    const current = registry.get(atoms.isolation);
    if (!current) {
      return;
    }
    registry.set(atoms.isolation, undefined);
    select([]);
    registry.set(atoms.path, current.back.path);
    setCamera(current.back.camera);
  };

  const zoomTo = (zoom: number) => {
    fitMode().takeOver();
    fitMode().exitFit();
    // From where the camera is headed, so a click during an animation retargets it rather than stepping from midway.
    camera().animateTo(zoomAt(camera().target(), centre(), zoom));
  };

  /**
   * Out to the shared ancestor of the open path and `target`, then in through each frame, animating only the last step;
   * false when `target` starts elsewhere (another root, or out of isolation), so nothing is selected there.
   */
  const navigateTo = (target: readonly ViewId[], animate: boolean): boolean => {
    const current = registry.get(atoms.path);
    if (target[0] !== current[0]) {
      return false;
    }
    let shared = 1;
    while (shared < Math.min(current.length, target.length) && current[shared] === target[shared]) {
      shared++;
    }
    const descend = target.slice(shared);
    // Zooming across many levels flies through every scene between them, so a long jump cuts to the target instead; a
    // target with a missing frame on the way is left to go as far as it can, as a cut there would land nowhere new.
    const reachable = descend.every((id, index) => portalTo(index === 0 ? target[shared - 1] : descend[index - 1], id));
    const cut = animate && reachable && current.length - shared + descend.length > MAX_ZOOM_LEVELS;
    const zoom = animate && !cut;
    if (shared < current.length || descend.length > 0) {
      // A drill still in flight would complete onto the new path and push its scene there, whatever the path becomes.
      camera().cancel?.();
    }
    if (shared < current.length) {
      drillOut(current.length - shared, zoom && descend.length === 0);
    }
    for (const [index, id] of descend.entries()) {
      const portal = portalTo(registry.get(atoms.path).at(-1), id);
      if (!portal) {
        break;
      }
      drillInto(portal, zoom && index === descend.length - 1);
    }
    if (cut) {
      // Read from the path just set, as the open View's draw scene follows it only on the next render.
      const landed = registry.get(store.views)[registry.get(atoms.path).at(-1) ?? ''];
      const fitted = fitBounds(landed ? fitFrame(landed) : EMPTY_FRAME, viewport(), inset(), NOMINAL_ZOOM);
      setCamera(fitted);
      const history = registry.get(atoms.history);
      const last = history.entries[history.index];
      last &&
        registry.set(atoms.history, {
          ...history,
          entries: history.entries.map((entry, index) =>
            index === history.index ? { ...last, camera: fitted } : entry,
          ),
        });
      registry.set(atoms.cut, registry.get(atoms.cut) + 1);
    }
    return true;
  };

  const fitNodes = (ids: Iterable<ElementId>, { path }: { path?: CameraPath } = {}) => {
    const scene = currentScene();
    const nodes = [...ids].flatMap((id) => scene.nodes[id] ?? []);
    const union = unionBounds(nodes.map(nodeBounds));
    if (union) {
      fitMode().exitFit();
      fitMode().takeOver();
      const size = fitMode().measure?.() ?? viewport();
      camera().animateTo(fitBounds(union, size, inset(), NOMINAL_ZOOM), undefined, undefined, path);
    }
  };

  const openView: NavigationCommands['openView'] = (target, { animate = true, select: ids } = {}) => {
    if (registry.get(atoms.isolation)) {
      exitIsolation();
    }
    if (navigateTo(target, animate) && ids) {
      select(ids);
    }
  };

  const openPlace: NavigationCommands['openPlace'] = ({ path, isolate: composite }, options = {}) => {
    if (composite === undefined) {
      return openView(path, options);
    }
    if (registry.get(atoms.isolation)?.composite !== composite) {
      isolate(composite);
    }
    if (navigateTo(path, options.animate ?? true) && options.select) {
      select(options.select);
    }
  };

  const navigation: NavigationCommands = {
    openView,
    openPlace,
    // An Object is edited where it stands; its definition is still opened on its own from the Objects panel.
    drillIn: (node, animate) => (isInstanceNode(node) ? enter(node) : drillInto(node, animate)),
    drillOut,
    back: () => {
      if (registry.get(atoms.inside)) {
        exitInside();
        return true;
      }
      if (registry.get(atoms.isolation)) {
        exitIsolation();
        return true;
      }
      return drillOut();
    },
    enter,
    exitInside,
    goHistory: (offset) => {
      const history = registry.get(atoms.history);
      const index = history.index + offset;
      const entry = history.entries[index];
      if (!entry) {
        return;
      }
      registry.set(atoms.history, { ...history, index });
      registry.set(atoms.path, entry.path);
      select([]);
      camera().animateTo(entry.camera);
    },
    openPath: (index) => {
      if (registry.get(atoms.isolation)) {
        if (index === 0) {
          exitIsolation();
        }
      } else {
        drillOut(registry.get(atoms.path).length - 1 - index);
      }
    },
    isolate,
    exitIsolation,
    fit: () => {
      const size = fitMode().enterFit() ?? viewport();
      camera().animateTo(fitBounds(frame?.() ?? fitFrame(currentScene()), size, inset(), NOMINAL_ZOOM));
    },
    fitSelection: () => fitNodes(registry.get(atoms.selection)),
    fitNodes,
    zoomTo,
    // Steps from the in-flight target: clicks in quick succession compound into one move instead of several jumps.
    zoomBy: (factor) => zoomTo(camera().target().zoom * factor),
    resetZoom: () => {
      fitMode().exitFit();
      camera().animateTo(zoomAt(registry.get(atoms.camera), centre(), NOMINAL_ZOOM));
    },
    moveTo: (target, duration) => {
      fitMode().exitFit();
      camera().animateTo(target, undefined, duration);
    },
    childFrame: (portal, child) => frameIn(portal, child),
    frame: (path, scene) => {
      const key = path.join(' ');
      for (const kept of [...frames.keys()]) {
        if (key !== kept && !key.startsWith(`${kept} `)) {
          frames.delete(kept);
        }
      }
      if (path.length < 2) {
        return frameOf(path, scene);
      }
      const kept = frames.get(key) ?? frameOf(path, scene);
      frames.set(key, kept);
      return kept;
    },
  };

  const look: LookCommands = {
    setTheme: (theme) => lookHandlers?.().onThemeChange?.(theme),
    setBackgroundGrid: (grid) => lookHandlers?.().onBackgroundGridChange?.(grid),
  };

  const document: DocumentEditCommands = {
    restack: (container, element, target, position) => {
      if (!capabilities().update) {
        return false;
      }
      const scene = currentScene();
      if (scene.id === container) {
        const z = restackZ(scene, element, target, position);
        z !== undefined && draw().apply(reorderElement(element, z));
        return z !== undefined;
      }
      // Another View, or an Object's definition: written to the store, as the open scene draws only its own.
      const views = registry.get(store.views);
      const host = views[container];
      const z = host && restackZ(host, element, target, position);
      if (!host || z === undefined) {
        return false;
      }
      const node = host.nodes[element];
      const link = host.links[element];
      const moved: RenderList2D = node
        ? { ...host, nodes: { ...host.nodes, [element]: { ...node, z } } }
        : link
          ? { ...host, links: { ...host.links, [element]: { ...link, z } } }
          : host;
      commit(() => registry.set(store.views, { ...views, [container]: moved }));
      return true;
    },
    order: (ids, place) => {
      if (!capabilities().update) {
        return false;
      }
      const scene = currentScene();
      // Nodes and links share one paint order, so they restack against each other: a shape brought to the front
      // goes over the links too, and a link sent to the back goes under the shapes.
      const keys = orderToEnd([...Object.values(scene.nodes), ...Object.values(scene.links)], ids, place);
      const moved = Object.entries(keys);
      if (moved.length === 0) {
        return false;
      }
      return commit(() => draw().apply(chainEdits(moved.map(([id, z]) => reorderElement(id, z)))));
    },
    duplicate: (ids, delta) => {
      const scene = currentScene();
      const { major } = grid();
      const step = delta ?? { x: major, y: major };
      const selected = [...ids];
      const copy = capabilities().create ? duplicateSelection(scene, selected, step, newId) : undefined;
      if (!copy) {
        return false;
      }
      const records = promotedBy(
        registry.get(store.views),
        selected.flatMap((id) => scene.nodes[id] ?? []),
      );
      applyWithRecords(draw(), copy.edit, (views) =>
        Object.keys(records).length > 0 ? { ...views, ...records } : views,
      );
      select(copy.ids);
      return true;
    },
    setEndMarker: (id, end, marker) => {
      const link = currentScene().links[id];
      if (!link || link.locked || !capabilities().update) {
        return false;
      }
      const ends = withEndMarker(linkMarkers(link), end, marker);
      draw().apply(updateElement(id, { tail: ends.tail, head: ends.head }));
      registry.set(atoms.linkEnds, ends);
      return true;
    },
  };

  return { document, navigation, look, selection, editing, tools };
};
