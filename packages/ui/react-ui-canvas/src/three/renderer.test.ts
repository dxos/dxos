//
// Copyright 2026 DXOS.org
//

import { Color3, NullEngine, PointerDragBehavior, Vector3 } from '@babylonjs/core';
import { describe, expect, test } from 'vitest';

import { type Scene, applyModelIntent } from '@dxos/scene';

import { NEU_PALETTE } from '../model/index.ts';
import { project } from './camera.ts';
import { GROUND_PLANE, planeThrough } from './plane.ts';
import { faceOutline, ringArea } from './regions.ts';
import { renderList } from './render-list.ts';
import { SceneRenderer3D, castsNeuShadow, itemSignature } from './renderer.ts';

describe('itemSignature', () => {
  test('new geometry of the same size is new geometry, and the same geometry is not', () => {
    const spec = { color: '#000000', kind: 'standard' as const, alpha: 1, edges: false };
    const mesh = () => ({ positions: new Float32Array(9), indices: new Uint32Array(3) });
    expect(itemSignature('solid', spec, mesh())).not.toBe(itemSignature('solid', spec, mesh()));
    const same = mesh();
    expect(itemSignature('solid', spec, same)).toBe(itemSignature('solid', spec, same));
  });
});

describe('SceneRenderer3D neu', () => {
  const engine = () =>
    new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });

  test('the ground is the 2D Neu ground of the mode, under the lowest item', () => {
    const camera: Scene.Camera3D = {
      target: { x: 0, y: 0, z: 0 },
      yaw: 0,
      pitch: 30,
      distance: 10,
      fov: 0.8,
      projection: 'perspective',
    };
    const document: Scene.SceneDocument = {
      scenes: [{ id: 's', dim: '3d', layout: 'root', camera }],
      layouts: [
        {
          id: 'root',
          dim: '3d',
          elements: { a: { id: 'a', kind: 'cube', center: { x: 0, y: 1, z: 0 }, scale: { x: 2, y: 2, z: 2 } } },
        },
      ],
      models: [],
    };
    for (const [theme, mode] of [
      ['neu-light', 'light'],
      ['neu-dark', 'dark'],
    ] as const) {
      const view = new SceneRenderer3D({ engine: engine(), theme, background: '#ffffff' });
      view.render(renderList(document), camera);
      expect(view.background).toBe(NEU_PALETTE[mode].ground);
      expect(view.groundLevel).toBeCloseTo(0);
      view.dispose();
    }
    // Other looks draw no ground of their own.
    const cad = new SceneRenderer3D({ engine: engine(), theme: 'cad', background: '#ffffff' });
    expect(cad.groundLevel).toBeUndefined();
    cad.dispose();
  });
});

describe('SceneRenderer3D.pick', () => {
  const CAMERA: Scene.Camera3D = {
    target: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 30,
    distance: 10,
    fov: 0.8,
    projection: 'perspective',
  };

  const doc = (elements: Scene.Element3D[], extra: Partial<Scene.SceneDocument> = {}): Scene.SceneDocument => ({
    scenes: [{ id: 's', dim: '3d', layout: 'root', camera: CAMERA }],
    layouts: [
      { id: 'root', dim: '3d', elements: Object.fromEntries(elements.map((element) => [element.id, element])) },
      ...(extra.layouts ?? []),
    ],
    models: extra.models ?? [],
  });

  const renderer = (document: Scene.SceneDocument) => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff', selection: '#ff8800' });
    view.render(renderList(document), CAMERA);
    return view;
  };

  test('selecting outlines the item by its silhouette, and deselecting removes it', () => {
    const view = renderer(
      doc([
        { id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } },
        { id: 'b', kind: 'sphere', center: { x: 3, y: 0, z: 0 } },
      ]),
    );
    view.select(['a']);
    expect(view.highlighted).toEqual(['a']);
    view.select(['b']);
    expect(view.highlighted).toEqual(['b']);
    view.select([]);
    expect(view.highlighted).toEqual([]);
    view.dispose();
  });

  /** A cube `half` out from the origin each way. */
  const cubeMesh = (half: number) => ({
    positions: new Float32Array(
      [0, 1, 2, 3, 4, 5, 6, 7].flatMap((corner) =>
        [corner & 1, corner & 2, corner & 4].map((bit) => (bit ? half : -half)),
      ),
    ),
    indices: new Uint32Array(
      [
        [0, 2, 3, 1],
        [4, 5, 7, 6],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [0, 4, 6, 2],
        [1, 3, 7, 5],
      ].flatMap(([a, b, c, d]) => [a, b, c, a, c, d]),
    ),
  });

  test('other triangles for an item go into the mesh it has, so a selected solid reshaped by a drag stays outlined', () => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff', selection: '#ff8800' });
    const list = renderList(doc([{ id: 'a', kind: 'solid', props: { op: 'union', operands: '' } }]));
    const [small, large] = [cubeMesh(1), cubeMesh(2)];
    view.render(list, CAMERA, { geometry: () => small });
    view.select(['a']);
    const mesh = engine.scenes[0].getMeshByName('item-a')?.uniqueId;
    expect(mesh).toBeDefined();
    expect(view.itemBounds().a.max.x).toBeCloseTo(1);

    view.render(list, CAMERA, { geometry: () => large });
    expect(engine.scenes[0].getMeshByName('item-a')?.uniqueId).toBe(mesh);
    expect(view.itemBounds().a.max.x).toBeCloseTo(2);
    expect(view.highlighted).toEqual(['a']);
    expect(view.boxes.a?.max.x).toBeCloseTo(2);
    view.dispose();
  });

  test('a solid with a face erased is drawn without it and from both sides, and is whole to what reads its triangles', () => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff', selection: '#ff8800' });
    const list = renderList(doc([{ id: 'a', kind: 'solid', props: { op: 'union', operands: '' } }]));
    const closed = cubeMesh(1);
    // The first face's two triangles are left out of what is drawn.
    const open = { ...cubeMesh(1), drawn: { positions: closed.positions, indices: closed.indices.slice(6) } };
    view.render(list, CAMERA, { geometry: () => closed });
    const mesh = engine.scenes[0].getMeshByName('item-a');
    expect(mesh?.getTotalIndices()).toBe(36);
    expect(mesh?.material?.backFaceCulling).toBe(true);
    const bounds = view.itemBounds().a;

    view.render(list, CAMERA, { geometry: () => open });
    expect(engine.scenes[0].getMeshByName('item-a')).toBe(mesh);
    expect(mesh?.getTotalIndices()).toBe(30);
    // The inside shows through the opening, lit from its own side.
    expect(mesh?.material?.backFaceCulling).toBe(false);
    expect(mesh?.material && 'twoSidedLighting' in mesh.material && mesh.material.twoSidedLighting).toBe(true);
    // Its bounds and its triangles, which faces, edges and points are read from, are the closed solid's.
    expect(view.itemBounds().a).toEqual(bounds);
    expect(view.worldMesh('a')?.indices).toHaveLength(36);

    view.render(list, CAMERA, { geometry: () => closed });
    expect(mesh?.getTotalIndices()).toBe(36);
    expect(mesh?.material?.backFaceCulling).toBe(true);
    view.dispose();
  });

  /** A renderer on its own engine, with the scene it draws in. */
  const rendered = (document: Scene.SceneDocument) => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff', selection: '#ff8800' });
    view.render(renderList(document), CAMERA);
    return { view, scene: engine.scenes[0] };
  };

  test('a snapped point that moves or clears frees the material it was drawn with', () => {
    const { view, scene } = rendered(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    const marks = () => scene.materials.filter(({ name }) => name === 'snap-point').length;
    view.snapPoint({ x: 1, y: 0, z: 0 });
    view.snapPoint({ x: 2, y: 0, z: 0 });
    view.snapPoint({ x: 3, y: 0, z: 0 });
    expect(marks()).toBe(1);
    view.snapPoint(undefined);
    expect(marks()).toBe(0);
    view.dispose();
  });

  test('a drawn edge of a partly clear item fades toward the background, as a line takes no alpha', () => {
    const line = (opacity?: number) =>
      doc([
        {
          id: 'e1',
          kind: 'edge',
          center: { x: 1, y: 0, z: 0 },
          props: { along: '-1,0,0 1,0,0' },
          ...(opacity === undefined ? {} : { overrides: { opacity } }),
        },
      ]);
    const { view } = rendered(line());
    expect(view.sketched('e1')).toEqual({ edge: { color: '#1f2937', width: 1.5 } });
    view.render(renderList(line(0.5)), CAMERA);
    const faded = Color3.Lerp(Color3.FromHexString('#ffffff'), Color3.FromHexString('#1f2937'), 0.5);
    expect(view.sketched('e1')).toEqual({ edge: { color: faded.toHexString().toLowerCase(), width: 1.5 } });
    view.dispose();
  });

  test("a solid erased down to its bottom keeps the closed solid's bounds, though no drawn triangle reaches its top", () => {
    const { view, scene } = rendered(doc([]));
    const list = renderList(doc([{ id: 'a', kind: 'solid', props: { op: 'union', operands: '' } }]));
    const closed = cubeMesh(1);
    // Only the bottom side's two triangles are drawn: every face touching a top corner is erased.
    const bottom = { ...closed, drawn: { positions: closed.positions, indices: closed.indices.slice(12, 18) } };
    view.render(list, CAMERA, { geometry: () => bottom });
    expect(scene.getMeshByName('item-a')?.getTotalIndices()).toBe(6);
    expect(view.itemBounds().a).toEqual({ min: { x: -1, y: -1, z: -1 }, max: { x: 1, y: 1, z: 1 } });
    view.dispose();
  });

  test('a selected or hovered face redrawn with every list leaves no material of the pane it replaced', () => {
    const cube = doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]);
    const { view, scene } = rendered(cube);
    view.selectParts('a', { faces: [{ normal: { x: 1, y: 0, z: 0 } }] });
    view.hoverFace('a', { x: 0, y: 1, z: 0 });
    view.render(renderList(cube), CAMERA);
    const materials = scene.materials.length;
    for (let frame = 0; frame < 3; frame++) {
      view.render(renderList(cube), CAMERA);
    }
    expect(scene.materials.length).toBe(materials);
    view.dispose();
  });

  test('a drawn face is as clear as its item, and neither it nor an edge is drawn or picked once the item is clear', () => {
    const sheet = (opacity?: number) => {
      const style = opacity === undefined ? {} : { overrides: { opacity } };
      return doc([
        { id: 'e1', kind: 'edge', center: { x: 1, y: 0, z: 0 }, props: { along: '-1,0,0 1,0,0' }, ...style },
        { id: 'e2', kind: 'edge', center: { x: 1, y: 0, z: 1 }, props: { along: '1,0,-1 -1,0,1' } },
        { id: 'e3', kind: 'edge', center: { x: 0, y: 0, z: 1 }, props: { along: '0,0,1 0,0,-1' } },
        { id: 'f', kind: 'face', props: { edges: 'e1 e2 e3' }, ...style },
      ]);
    };
    const { view, scene } = rendered(sheet());
    const alphas = () => ['item-f', 'back-f'].map((name) => scene.getMeshByName(name)?.material?.alpha ?? 0);
    const [front, back] = alphas();
    view.render(renderList(sheet(0.5)), CAMERA);
    const [halfFront, halfBack] = alphas();
    expect(halfFront).toBeCloseTo(front / 2);
    expect(halfBack).toBeCloseTo(back / 2);
    view.render(renderList(sheet(0)), CAMERA);
    expect(scene.getMeshByName('item-f')?.isEnabled()).toBe(false);
    expect(scene.getMeshByName('item-e1')?.isEnabled()).toBe(false);
    // The two edges still drawn offer their ends; the clear one and the face offer none.
    expect(view.inferencePoints()).toHaveLength(4);
    view.dispose();
  });

  test('a body offers its own corners to infer from, a pyramid its apex, and nothing off it', () => {
    const { view } = rendered(
      doc([
        { id: 'c', kind: 'cube', center: { x: 0, y: 0, z: 0 } },
        { id: 'p', kind: 'pyramid', center: { x: 4, y: 0, z: 0 } },
      ]),
    );
    const top = (points: Scene.Vec3[]) => points.reduce((high, point) => (point.y > high.y ? point : high));
    const cube = view.inferencePoints(['p']);
    expect(cube).toHaveLength(8);
    const pyramid = view.inferencePoints(['c']);
    expect(pyramid).toHaveLength(5);
    const apex = top(pyramid);
    expect([apex.x, apex.z].map((value) => Math.round(value * 1000) / 1000)).toEqual([4, 0]);
    view.dispose();
  });

  test('an edged item given other triangles and another colour draws its edges in the new colour', () => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff' });
    const { items, links } = renderList(doc([{ id: 'a', kind: 'solid', props: { op: 'union', operands: '' } }]));
    const styled = (color: string) => ({
      items: items.map((item) => ({ ...item, style: { color, stroke: 'solid' as const } })),
      links,
    });
    const [small, large] = [cubeMesh(1), cubeMesh(2)];
    const edges = () => engine.scenes[0].getMeshByName('item-a')?.edgesColor;

    view.render(styled('#ff0000'), CAMERA, { geometry: () => small });
    expect(edges()?.r).toBeCloseTo(0.45);
    expect(edges()?.b).toBeCloseTo(0);
    view.render(styled('#0000ff'), CAMERA, { geometry: () => large });
    expect(edges()?.r).toBeCloseTo(0);
    expect(edges()?.b).toBeCloseTo(0.45);
    // The colour alone changes too, which rebuilds nothing.
    view.render(styled('#ff0000'), CAMERA, { geometry: () => large });
    expect(edges()?.r).toBeCloseTo(0.45);
    view.dispose();
  });

  test('an item that stops being a composite frame is picked through to, with the meshes it has or other triangles', () => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff' });
    const { items, links } = renderList(doc([{ id: 'a', kind: 'solid', props: { op: 'union', operands: '' } }]));
    const frames = { items: items.map((item) => ({ ...item, frame: true })), links };
    const [small, large] = [cubeMesh(1), cubeMesh(2)];
    const through = () => view.pick({ x: 400, y: 300 }, { through: true }).item;

    view.render(frames, CAMERA, { geometry: () => small });
    expect(through()).toBeUndefined();
    view.render({ items, links }, CAMERA, { geometry: () => small });
    expect(through()).toBe('a');

    view.render(frames, CAMERA, { geometry: () => small });
    expect(through()).toBeUndefined();
    view.render({ items, links }, CAMERA, { geometry: () => large });
    expect(through()).toBe('a');
    view.dispose();
  });

  test('a selected item gets a world-aligned box of its bounds in the selection colour, removed on deselect', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 1, y: 2, z: 3 }, scale: { x: 2, y: 4, z: 6 } }]));
    view.select(['a']);
    const box = view.boxes.a;
    expect(box?.color).toBe('#ff8800');
    expect(box?.min.x).toBeCloseTo(0);
    expect(box?.max.x).toBeCloseTo(2);
    expect(box?.min.y).toBeCloseTo(0);
    expect(box?.max.y).toBeCloseTo(4);
    expect(box?.min.z).toBeCloseTo(0);
    expect(box?.max.z).toBeCloseTo(6);
    expect(view.highlightColor).toBe('#ff8800');
    view.select([]);
    expect(view.boxes).toEqual({});
    view.select(['a']);
    view.dispose();
    expect(view.boxes).toEqual({});
  });

  test("a selected item's box follows it when it moves, and keeps to the new selection colour", () => {
    const cube = (x: number): Scene.Element3D => ({ id: 'a', kind: 'cube', center: { x, y: 0, z: 0 } });
    const view = renderer(doc([cube(0)]));
    view.select(['a']);
    expect(view.boxes.a?.min.x).toBeCloseTo(-0.5);
    view.render(renderList(doc([cube(3)])), CAMERA);
    expect(view.boxes.a?.min.x).toBeCloseTo(2.5);
    view.setSelectionColor('#00ff00');
    expect(view.boxes.a?.color).toBe('#00ff00');
    view.dispose();
  });

  test('a selected group, which draws no mesh of its own, has one box round its members', () => {
    const flat = doc([
      { id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } },
      { id: 'b', kind: 'cube', center: { x: 4, y: 0, z: 0 } },
      { id: 'c', kind: 'cube', center: { x: 0, y: 0, z: 8 } },
    ]);
    const model: Scene.ModelRecord = { id: 'm', dim: '3d', objects: {} };
    const grouped = applyModelIntent(
      {
        ...flat,
        layouts: flat.layouts.map((layout) => ({ ...layout, model: 'm' })),
        models: [model],
      },
      { kind: 'group', model: 'm', layout: 'root', id: 'g', members: ['a', 'b'] },
    );
    expect(grouped.problems).toEqual([]);
    const view = renderer(grouped.doc);
    view.select(['g']);
    // One box, from the left of A to the right of B, and none round the element left out of the group.
    expect(Object.keys(view.boxes)).toEqual(['g']);
    expect(view.boxes.g?.min.x).toBeCloseTo(-0.5);
    expect(view.boxes.g?.max.x).toBeCloseTo(4.5);
    expect(view.boxes.g?.max.z).toBeCloseTo(0.5);
    view.select([]);
    expect(view.boxes).toEqual({});
    view.dispose();
  });

  test("a selected item's box follows its mesh on every frame of a gizmo drag, before the document has the move", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    view.select(['a']);
    view.attachGizmo('a', 'move', () => {});
    const scene = view.gizmoLayer?.originalScene;
    const mesh = scene?.getMeshByName('item-a');
    expect(mesh).toBeTruthy();
    // A gizmo moves, turns and scales the mesh itself; the document changes only on the release.
    mesh?.position.set(3, 0, 0);
    scene?.render();
    expect(view.boxes.a?.min.x).toBeCloseTo(2.5);
    expect(view.boxes.a?.max.x).toBeCloseTo(3.5);
    mesh?.scaling.set(2, 1, 1);
    scene?.render();
    expect(view.boxes.a?.min.x).toBeCloseTo(2);
    expect(view.boxes.a?.max.x).toBeCloseTo(4);
    view.dispose();
  });

  test('the move gizmo on a solid built from others stands at its middle, not the origin, and a drag on it moves the solid', () => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff' });
    const list = renderList(doc([{ id: 'a', kind: 'solid', props: { op: 'union', operands: '' } }]));
    // A solid's triangles are in the world, about its middle at (5, 1, 0), and its mesh stands at the origin.
    const cube = cubeMesh(1);
    const away = { ...cube, positions: cube.positions.map((value, index) => value + [5, 1, 0][index % 3]) };
    view.render(list, CAMERA, { geometry: () => away });
    const ends: Scene.Vec3[] = [];
    view.attachGizmo('a', 'move', ({ center }) => ends.push(center));
    expect(view.gizmoAt?.x).toBeCloseTo(5);
    expect(view.gizmoAt?.y).toBeCloseTo(1);
    expect(view.gizmoAt?.z).toBeCloseTo(0);

    const handles =
      view.gizmoLayer?.utilityLayerScene.meshes.flatMap((handle) =>
        handle.behaviors.flatMap((behavior) => (behavior instanceof PointerDragBehavior ? [behavior] : [])),
      ) ?? [];
    expect(handles.length).toBeGreaterThan(0);
    const press = { dragPlanePoint: Vector3.Zero(), pointerId: 1, pointerInfo: null };
    handles[0].onDragStartObservable.notifyObservers(press);
    handles[0].onDragObservable.notifyObservers({
      ...press,
      delta: Vector3.Right().scale(2),
      dragPlaneNormal: Vector3.Forward(),
      dragDistance: 2,
    });
    handles[0].onDragEndObservable.notifyObservers(press);
    // The mesh moved as far as the gizmo, which still stands at the middle; the host hears the mesh's own place.
    expect(engine.scenes[0].getMeshByName('item-a')?.position.x).toBeCloseTo(2);
    expect(view.gizmoAt?.x).toBeCloseTo(7);
    expect(ends).toHaveLength(1);
    expect(ends[0].x).toBeCloseTo(2);

    // A turn stands where it turns the body about, which is the mesh's own place.
    view.attachGizmo('a', 'rotate', () => {});
    expect(view.gizmoAt).toBeUndefined();
    view.dispose();
  });

  test("a drag on a built solid's gizmo, near another body's corner, lands the gizmo level with the corner", () => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff' });
    const list = renderList(
      doc([
        { id: 'a', kind: 'solid', props: { op: 'union', operands: '' } },
        { id: 'q', kind: 'cube', center: { x: -2, y: 1.5, z: 0 }, scale: { x: 1, y: 3, z: 1 } },
      ]),
    );
    // The solid's middle is at (2, 1, 0), a unit above its mesh's origin.
    const cube = cubeMesh(1);
    const away = { ...cube, positions: cube.positions.map((value, index) => value + [2, 1, 0][index % 3]) };
    view.render(list, CAMERA, { geometry: (item) => (item.key === 'a' ? away : undefined) });
    view.setSnap(true);
    const ends: Scene.Vec3[] = [];
    view.attachGizmo('a', 'move', ({ center }) => ends.push(center));
    expect(view.gizmoAt?.y).toBeCloseTo(1);

    // The pointer rests on the tall cube's top corner, at a height of 3.
    const scene = engine.scenes[0];
    const corner = project(CAMERA, { width: 800, height: 600 }, { x: -1.5, y: 3, z: 0.5 });
    expect(corner).toBeDefined();
    scene.pointerX = corner?.x ?? 0;
    scene.pointerY = corner?.y ?? 0;
    const handles =
      view.gizmoLayer?.utilityLayerScene.meshes.flatMap((handle) =>
        handle.behaviors.flatMap((behavior) => (behavior instanceof PointerDragBehavior ? [behavior] : [])),
      ) ?? [];
    const press = { dragPlanePoint: Vector3.Zero(), pointerId: 1, pointerInfo: null };
    handles[0].onDragStartObservable.notifyObservers(press);
    handles[0].onDragObservable.notifyObservers({
      ...press,
      delta: Vector3.Up().scale(1.7),
      dragPlaneNormal: Vector3.Forward(),
      dragDistance: 1.7,
    });
    handles[0].onDragEndObservable.notifyObservers(press);
    // The gizmo, at the solid's middle, lands level with the corner; the mesh's origin is a unit below it.
    expect(view.gizmoAt?.y).toBeCloseTo(3);
    expect(ends[0].y).toBeCloseTo(2);
    view.dispose();
  });

  test('a scale handle sizes the item in step with its travel: the side it pulls follows it, however far it has gone', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 1, z: 1 } }]));
    view.select(['a']);
    view.attachGizmo('a', 'scale', () => {});
    const mesh = view.gizmoLayer?.originalScene.getMeshByName('item-a');
    // The handles' drags, in the order Babylon makes them: the even one, then x, y and z.
    const handles =
      view.gizmoLayer?.utilityLayerScene.meshes.flatMap((handle) =>
        handle.behaviors.flatMap((behavior) => (behavior instanceof PointerDragBehavior ? [behavior] : [])),
      ) ?? [];
    expect(handles).toHaveLength(4);
    const press = { dragPlanePoint: Vector3.Zero(), pointerId: 1, pointerInfo: null };
    const pull = (handle: PointerDragBehavior, axis: Vector3, distance: number) =>
      handle.onDragObservable.notifyObservers({
        ...press,
        delta: axis.scale(distance),
        dragPlaneNormal: Vector3.Forward(),
        dragDistance: distance,
      });

    // The cube is 2 long: a handle taken 0.5 along x takes that side 0.5 on, and the far side as far the other way.
    handles[1].onDragStartObservable.notifyObservers(press);
    const lengths = [0.5, 0.5, 0.5].map(() => {
      pull(handles[1], Vector3.Right(), 0.5);
      return view.extent('a', { x: 1, y: 0, z: 0 });
    });
    expect(lengths[0]).toBeCloseTo(3);
    expect(lengths[1]).toBeCloseTo(4);
    expect(lengths[2]).toBeCloseTo(5);
    expect(mesh?.scaling.y).toBeCloseTo(1);
    handles[1].onDragEndObservable.notifyObservers(press);

    // The even handle keeps the proportions: its travel goes onto the height, and the other sides in the same ratio.
    handles[0].onDragStartObservable.notifyObservers(press);
    pull(handles[0], Vector3.Up(), 0.25);
    pull(handles[0], Vector3.Up(), 0.25);
    expect(view.extent('a', { x: 0, y: 1, z: 0 })).toBeCloseTo(2);
    expect(view.extent('a', { x: 1, y: 0, z: 0 })).toBeCloseTo(10);
    handles[0].onDragEndObservable.notifyObservers(press);
    view.dispose();
  });

  test("the parts' handle stands free of any item, tells how far it is dragged, and lands on the grid", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    const moves: Scene.Vec3[] = [];
    const ends: Scene.Vec3[] = [];
    const on = { move: (delta: Scene.Vec3) => moves.push(delta), end: (delta: Scene.Vec3) => ends.push(delta) };
    view.attachHandle({ x: 0.5, y: 0.5, z: 0 }, on);
    expect(view.handle).toEqual({ x: 0.5, y: 0.5, z: 0 });
    const mesh = view.gizmoLayer?.originalScene.getMeshByName('item-a');
    const handles =
      view.gizmoLayer?.utilityLayerScene.meshes.flatMap((handle) =>
        handle.behaviors.flatMap((behavior) => (behavior instanceof PointerDragBehavior ? [behavior] : [])),
      ) ?? [];
    expect(handles.length).toBeGreaterThan(0);
    const press = { dragPlanePoint: Vector3.Zero(), pointerId: 1, pointerInfo: null };
    const pull = (distance: number) =>
      handles[0].onDragObservable.notifyObservers({
        ...press,
        delta: Vector3.Right().scale(distance),
        dragPlaneNormal: Vector3.Forward(),
        dragDistance: distance,
      });

    // Free: the handle goes where it is taken, and the item it is over does not move.
    handles[0].onDragStartObservable.notifyObservers(press);
    pull(0.2);
    pull(0.13);
    expect(moves.at(-1)?.x).toBeCloseTo(0.33);
    // Put back where it stood part way through (the host redraws on every move): the drag keeps its place.
    view.attachHandle({ x: 0.5, y: 0.5, z: 0 }, on);
    expect(view.handle?.x).toBeCloseTo(0.83);
    handles[0].onDragEndObservable.notifyObservers(press);
    expect(ends).toHaveLength(1);
    expect(ends[0].x).toBeCloseTo(0.33);
    expect([ends[0].y, ends[0].z]).toEqual([0, 0]);
    expect(mesh?.position.x).toBeCloseTo(0);
    expect(view.takeDrag()).toBe(true);

    // Snapping: the release lands the travel on a whole step, so a corner that stood on the grid stays on it.
    view.setSnap(true);
    view.attachHandle({ x: 0.5, y: 0.5, z: 0 }, on);
    handles[0].onDragStartObservable.notifyObservers(press);
    pull(0.33);
    handles[0].onDragEndObservable.notifyObservers(press);
    expect(ends[1].x).toBeCloseTo(Math.round(0.33 / view.gizmoSnap.move) * view.gizmoSnap.move);
    expect(view.handle?.x).toBeCloseTo(0.5 + ends[1].x);

    // Turned to stand up along a slant: a drag along it lands a whole step along the slant, not along the world's axes.
    const slant = { x: -1 / Math.sqrt(5), y: 2 / Math.sqrt(5), z: 0 };
    view.attachHandle({ x: 0, y: 1, z: 0 }, on, slant);
    expect(view.handleUp?.x).toBeCloseTo(slant.x);
    expect(view.handleUp?.y).toBeCloseTo(slant.y);
    handles[0].onDragStartObservable.notifyObservers(press);
    handles[0].onDragObservable.notifyObservers({
      ...press,
      delta: new Vector3(slant.x, slant.y, slant.z).scale(0.33),
      dragPlaneNormal: Vector3.Forward(),
      dragDistance: 0.33,
    });
    handles[0].onDragEndObservable.notifyObservers(press);
    const along = Math.round(0.33 / view.gizmoSnap.move) * view.gizmoSnap.move;
    expect(ends[2].x).toBeCloseTo(slant.x * along);
    expect(ends[2].y).toBeCloseTo(slant.y * along);
    expect(ends[2].z).toBeCloseTo(0);
    // Upright again when no direction is given.
    view.attachHandle({ x: 0.5, y: 0.5, z: 0 }, on);
    expect(view.handleUp?.y).toBeCloseTo(1);

    // An item's gizmo takes its place, and so does nothing at all.
    view.attachGizmo('a', 'move', () => {});
    expect(view.handle).toBeUndefined();
    view.attachHandle({ x: 1, y: 0, z: 0 }, on);
    expect(view.handle).toEqual({ x: 1, y: 0, z: 0 });
    view.attachHandle(undefined);
    expect(view.handle).toBeUndefined();
    view.dispose();
  });

  test('intersecting or coplanar items never cut into the outline: only selected items reach its mask', () => {
    const view = renderer(
      doc([
        { id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } },
        { id: 'b', kind: 'cube', center: { x: 0.5, y: 0, z: 0.5 } },
      ]),
    );
    view.setGrid(true);
    view.select(['a']);
    expect(view.outlineOccluders).toEqual([]);
    view.select(['b']);
    expect(view.outlineOccluders).toEqual([]);
    view.dispose();
  });

  test('a selected box is drawn over the scene, so a face it lies on cannot stripe it', () => {
    const view = renderer(
      doc([
        { id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } },
        { id: 'b', kind: 'cube', center: { x: 1, y: 0, z: 0 } },
      ]),
    );
    view.select(['a']);
    expect(view.boxes.a?.onTop).toBe(true);
    view.dispose();
  });

  test("a selected face is drawn over that side of the item's bounds in the selection colour, and cleared", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 1, y: 2, z: 3 }, scale: { x: 2, y: 4, z: 6 } }]));
    view.selectParts('a', { faces: [{ normal: { x: 1, y: 0, z: 0 } }] });
    expect(view.face?.key).toBe('a');
    expect(view.face?.center.x).toBeCloseTo(2);
    expect(view.face?.center.y).toBeCloseTo(2);
    expect(view.face?.center.z).toBeCloseTo(3);
    expect(view.face?.color).toBe('#ff8800');
    view.selectParts(undefined);
    expect(view.face).toBeUndefined();
    view.selectParts('a', { faces: [{ normal: { x: 0, y: -1, z: 0 } }] });
    expect(view.face?.center.y).toBeCloseTo(0);
    view.dispose();
    expect(view.face).toBeUndefined();
  });

  test("an opened item's selected faces, edges and points are marked, and nothing else of it, at a fixed size on screen", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 2, z: 2 } }]));
    const corner = { x: 1, y: 1, z: 1 };
    const next = { x: -1, y: 1, z: 1 };
    view.selectParts('a', {
      faces: [{ normal: { x: 1, y: 0, z: 0 } }, { normal: { x: 0, y: 1, z: 0 } }],
      edges: [[corner, next]],
      points: [corner],
    });
    // The first face is the one the single-face reading reports.
    expect(view.face?.normal).toEqual({ x: 1, y: 0, z: 0 });
    expect(view.parts?.faces).toBe(2);
    expect(view.parts?.edges).toEqual([[corner, next]]);
    expect(view.parts?.points).toEqual([corner]);
    expect(view.parts?.color).toBe('#ff8800');
    // An edge's bar, then the selected point's dot: each as wide on screen as it is meant to be.
    const widths = view.parts?.widths.map((width) => Math.round(width));
    expect(widths).toEqual([4, 11]);
    // A camera move keeps them that size.
    view.render(
      renderList(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 2, z: 2 } }])),
      {
        ...CAMERA,
        distance: CAMERA.distance * 3,
      },
    );
    expect(view.parts?.widths.map((width) => Math.round(width))).toEqual([4, 11]);
    // The edge or the point under the pointer is drawn slighter than a selected one, after those that are selected.
    view.selectParts('a', { edges: [[corner, next]], hover: { point: next } });
    expect(view.parts?.hover).toEqual({ point: next });
    expect(view.parts?.widths.map((width) => Math.round(width))).toEqual([4, 7]);
    view.selectParts('a', { hover: { edge: [corner, next] } });
    expect(view.parts?.widths.map((width) => Math.round(width))).toEqual([2]);
    view.selectParts('a', {});
    expect(view.parts?.widths).toEqual([]);
    // An item that is not drawn has nothing marked, and none clears the marks.
    view.selectParts('missing', { points: [corner] });
    expect(view.parts?.widths).toEqual([]);
    view.selectParts(undefined);
    expect(view.parts).toBeUndefined();
    expect(view.face).toBeUndefined();
    view.dispose();
  });

  test('a drawn edge is a line and a drawn face a sheet: neither is outlined or boxed, each is marked in itself', () => {
    const edge = (id: string, center: Scene.Vec3, along: string): Scene.Element3D => ({
      id,
      kind: 'edge',
      center,
      props: { along },
    });
    // A triangle on the ground, and a cube standing clear of it.
    const view = renderer(
      doc([
        edge('e1', { x: 1, y: 0, z: 0 }, '-1,0,0 1,0,0'),
        edge('e2', { x: 1, y: 0, z: 1 }, '1,0,-1 -1,0,1'),
        edge('e3', { x: 0, y: 0, z: 1 }, '0,0,1 0,0,-1'),
        { id: 'f', kind: 'face', props: { edges: 'e1 e2 e3' } },
        { id: 'a', kind: 'cube', center: { x: 5, y: 0, z: 0 } },
      ]),
    );
    // An edge is a line of one width on screen, in a tone that stands out from the light ground.
    expect(view.sketched('e1')).toEqual({ edge: { color: '#1f2937', width: 1.5 } });
    // A face's front is lighter than its back, and it stands at its edges' middle.
    expect(view.sketched('f')).toEqual({ face: { front: '#f1f5f9', back: '#b6c4da' } });
    const bounds = view.bounds('f');
    expect(
      [bounds?.min.x, bounds?.max.x, bounds?.min.z, bounds?.max.z].map((value) => Number(value?.toFixed(3))),
    ).toEqual([0, 2, 0, 2]);
    expect([view.bounds('e1')?.min.x, view.bounds('e1')?.max.x]).toEqual([0, 2]);
    expect(view.sketched('a')).toBeUndefined();

    // Selected, each takes the selection's colour, the edge a little wider; neither has a silhouette or a box.
    view.select(['e1', 'f']);
    expect(view.sketched('e1')).toEqual({ edge: { color: '#ff8800', width: 3 } });
    const tinted = view.sketched('f');
    expect(tinted && 'face' in tinted && tinted.face.front).not.toBe('#f1f5f9');
    expect(view.highlighted).toEqual([]);
    expect(view.boxes).toEqual({});
    view.select(['a']);
    expect(view.sketched('e1')).toEqual({ edge: { color: '#1f2937', width: 1.5 } });
    expect(view.highlighted).toEqual(['a']);

    // A face whose edges no longer close is not drawn; put back, it is.
    const open = doc([
      edge('e1', { x: 1, y: 0, z: 0 }, '-1,0,0 1,0,0'),
      edge('e2', { x: 1, y: 0, z: 1 }, '1,0,-1 -1,0,1'),
      edge('e3', { x: 3, y: 0, z: 1 }, '0,0,1 0,0,-1'),
      { id: 'f', kind: 'face', props: { edges: 'e1 e2 e3' } },
    ]);
    view.render(renderList(open), CAMERA);
    expect(view.sketched('f')).toBeUndefined();
    expect(view.sketched('e3')).toBeDefined();
    view.dispose();
  });

  test('hidden geometry draws every edge of every triangle of each item, once, and goes when switched off', () => {
    const cube = [{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 2, z: 2 } }];
    const view = renderer(doc(cube));
    expect(view.hiddenGeometry).toBe(false);
    expect(view.hiddenEdges('a')).toBeUndefined();
    view.setHiddenGeometry(true);
    // A box's twelve edges and the diagonal across each of its six sides.
    expect(view.hiddenEdges('a')).toBe(18);
    // An item drawn later is given its own.
    view.render(renderList(doc([...cube, { id: 'b', kind: 'cube', center: { x: 4, y: 0, z: 0 } }])), CAMERA);
    expect(view.hiddenEdges('b')).toBe(18);
    view.setHiddenGeometry(false);
    expect(view.hiddenEdges('a')).toBeUndefined();
    expect(view.hiddenEdges('b')).toBeUndefined();
    view.dispose();
  });

  test("a hovered face is outlined round that side of the item's bounds, a closed loop, and cleared", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 1, y: 2, z: 3 }, scale: { x: 2, y: 4, z: 6 } }]));
    view.hoverFace('a', { x: 1, y: 0, z: 0 });
    const outline = view.hoveredFace?.outline.map(({ x, y, z }) =>
      [x, y, z].map((value) => Math.round(value * 100) / 100),
    );
    expect(view.hoveredFace?.key).toBe('a');
    expect(outline).toHaveLength(5);
    expect(outline?.[0]).toEqual(outline?.[4]);
    expect(new Set(outline?.map(([x]) => x))).toEqual(new Set([2]));
    expect(new Set(outline?.map(([, y, z]) => `${y},${z}`))).toEqual(new Set(['0,0', '4,0', '4,6', '0,6']));
    view.hoverFace(undefined);
    expect(view.hoveredFace).toBeUndefined();
    view.hoverFace('a', { x: 0, y: 1, z: 0 });
    view.dispose();
    expect(view.hoveredFace).toBeUndefined();
  });

  const rounded = (points: readonly { x: number; y: number; z: number }[] | undefined) =>
    points?.map(({ x, y, z }) => [x, y, z].map((value) => Math.round(value * 100) / 100 + 0));

  test('a face that is not a whole side of the bounds is marked and outlined by its own ring', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 2, z: 2 } }]));
    // The corner triangle of the top, between the middles of two of its edges.
    const up = { x: 0, y: 1, z: 0 };
    const ring = [
      { x: 1, y: 1, z: 0 },
      { x: 1, y: 1, z: 1 },
      { x: 0, y: 1, z: 1 },
    ];
    view.hoverFace('a', up, ring);
    const outline = rounded(view.hoveredFace?.outline);
    expect(outline).toEqual([
      [1, 1, 0],
      [1, 1, 1],
      [0, 1, 1],
      [1, 1, 0],
    ]);
    view.selectParts('a', { faces: [{ normal: up, ring }] });
    expect(view.face?.center.x).toBeCloseTo(2 / 3);
    expect(view.face?.center.z).toBeCloseTo(2 / 3);
    expect(view.face?.center.y).toBeCloseTo(1, 2);
    // The same face again changes nothing; the whole side again is the side of the bounds.
    view.hoverFace('a', up, [...ring]);
    expect(rounded(view.hoveredFace?.outline)).toEqual(outline);
    view.hoverFace('a', up);
    expect(view.hoveredFace?.outline).toHaveLength(5);
    view.selectParts('a', { faces: [{ normal: up }] });
    expect(view.face?.center.x).toBeCloseTo(0);
    view.dispose();
  });

  test("an item's triangles in the world give its face's outline, and a point goes to its own coordinates and back", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 1, y: 2, z: 3 }, scale: { x: 2, y: 4, z: 6 } }]));
    const mesh = view.worldMesh('a');
    const up = { x: 0, y: 1, z: 0 };
    const top = mesh && faceOutline(mesh, up, { x: 1, y: 4, z: 3 });
    expect(top).toHaveLength(4);
    expect(ringArea(top ?? [], up)).toBeCloseTo(12);
    // A cube's own coordinates are a unit cube's, whatever its size: the middle of its top's +z edge.
    const one = (point: Scene.Vec3 | undefined) => rounded(point && [point])?.[0];
    expect(one(view.toOwn('a', { x: 1, y: 4, z: 6 }))).toEqual([0, 0.5, 0.5]);
    expect(one(view.toWorld('a', { x: 0, y: 0.5, z: 0.5 }))).toEqual([1, 4, 6]);
    // A face's direction is kept through an uneven resize.
    expect(one(view.toOwn('a', up, 'normal'))).toEqual([0, 1, 0]);
    expect(one(view.toWorld('a', up, 'normal'))).toEqual([0, 1, 0]);
    expect(view.worldMesh('missing')).toBeUndefined();
    expect(view.toOwn('missing', up)).toBeUndefined();
    view.dispose();
  });

  test('a score is drawn on the face of its item, moves and resizes with it, and goes when it does', () => {
    const cube = (center: Scene.Vec3, size: number): Scene.Element3D => ({
      id: 'a',
      kind: 'cube',
      center,
      scale: { x: size, y: size, z: size },
    });
    const score: Scene.Element3D = {
      id: 's',
      kind: 'score',
      props: { target: 'a', face: { x: 0, y: 1, z: 0 }, along: '0.5,0.5,0 0,0.5,0.5' },
    };
    const view = renderer(doc([cube({ x: 0, y: 0, z: 0 }, 2), score]));
    expect(rounded(view.scores.s)).toEqual([
      [1, 1, 0],
      [0, 1, 1],
    ]);
    view.render(renderList(doc([cube({ x: 3, y: 0, z: 0 }, 4), score])), CAMERA);
    expect(rounded(view.scores.s)).toEqual([
      [5, 2, 0],
      [3, 2, 2],
    ]);
    // A score is no body: nothing picks it, and it has no bounds of its own.
    expect(view.bounds('s')).toBeUndefined();
    view.render(renderList(doc([{ ...cube({ x: 3, y: 0, z: 0 }, 4), hidden: true }, score])), CAMERA);
    expect(view.scores).toEqual({});
    view.dispose();
  });

  test('a line being drawn is shown in the snap colour, and cleared', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    const points = [
      { x: 0.5, y: 0.5, z: 0 },
      { x: 0, y: 0.5, z: 0.5 },
    ];
    view.showLine(points);
    expect(view.guideLine?.points).toEqual(points);
    expect(view.guideLine?.color).toBe('#f59e0b');
    view.showLine(undefined);
    expect(view.guideLine).toBeUndefined();
    view.showLine(points);
    view.dispose();
    expect(view.guideLine).toBeUndefined();
  });

  test('with snapping on, a gizmo moves by the minor grid unit, turns by 15 degrees and scales by a tenth; off, freely', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    view.setSnap(true);
    view.attachGizmo('a', 'move', () => {});
    expect(view.gizmoSnap).toEqual({ move: 0.25, rotate: 15, scale: 0.1 });
    view.setSnap(false);
    expect(view.gizmoSnap).toEqual({ move: 0, rotate: 0, scale: 0 });
    view.dispose();
  });

  test("an item's extent along an axis is its world size that way; an item not drawn has none", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 4, z: 6 } }]));
    expect(view.extent('a', { x: 0, y: 1, z: 0 })).toBeCloseTo(4);
    expect(view.extent('a', { x: 0, y: 0, z: -1 })).toBeCloseTo(6);
    expect(view.extent('missing', { x: 1, y: 0, z: 0 })).toBeUndefined();
    view.dispose();
  });

  test('a scale gizmo on an item whose aspect is locked offers only its even handle; otherwise every axis', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    view.attachGizmo('a', 'scale', () => {}, { uniform: true });
    expect(view.scaleAxes).toBe(false);
    view.attachGizmo('a', 'scale', () => {});
    expect(view.scaleAxes).toBe(true);
    view.dispose();
  });

  test('the ground grid is hidden until shown, and hides again', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    expect(view.grid).toBe(false);
    view.setGrid(true);
    expect(view.grid).toBe(true);
    view.setGrid(false);
    expect(view.grid).toBe(false);
    view.dispose();
  });

  test('the axes are hidden until shown, and hide again', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    expect(view.axes).toBe(false);
    view.setAxes(true);
    expect(view.axes).toBe(true);
    view.setAxes(false);
    expect(view.axes).toBe(false);
    view.dispose();
  });

  test('the ground grid is never picked', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 20, y: 0, z: 0 } }]));
    view.setGrid(true);
    expect(view.pick({ x: 400, y: 300 }).item).toBeUndefined();
    view.dispose();
  });

  test('the screen centre over a cube at the origin picks its key', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    expect(view.pick({ x: 400, y: 300 })).toMatchObject({ item: 'a' });
    view.dispose();
  });

  test('empty space picks a point on the work plane, which is the ground until it moves', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 20, y: 0, z: 0 } }]));
    expect(view.plane).toEqual(GROUND_PLANE);
    view.setPlane(planeThrough(GROUND_PLANE, { x: 0, y: -2, z: 0 }));
    expect(view.pick({ x: 400, y: 300 }).point?.y).toBeCloseTo(-2);
    view.dispose();
  });

  test("an item's bounds and the middle of one of its faces, in the world; an item not drawn has none", () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 1, y: 2, z: 3 }, scale: { x: 2, y: 4, z: 6 } }]));
    const round = (point?: Scene.Vec3) => point && [point.x, point.y, point.z].map((value) => Number(value.toFixed(2)));
    expect(round(view.bounds('a')?.min)).toEqual([0, 0, 0]);
    expect(round(view.bounds('a')?.max)).toEqual([2, 4, 6]);
    expect(round(view.faceCenter('a', { x: 0, y: 1, z: 0 }))).toEqual([1, 4, 3]);
    expect(round(view.faceCenter('a', { x: -1, y: 0, z: 0 }))).toEqual([0, 2, 3]);
    expect(view.bounds('missing')).toBeUndefined();
    view.dispose();
  });

  test("every other item's world bounds, for snapping a moving one against", () => {
    const view = renderer(
      doc([
        { id: 'a', kind: 'cube', center: { x: 0, y: 0.5, z: 0 } },
        { id: 'b', kind: 'cube', center: { x: 3, y: 0.5, z: 0 } },
      ]),
    );
    const boxes = view.itemBounds(['a']);
    expect(Object.keys(boxes)).toEqual(['b']);
    expect(boxes.b.min.x).toBeCloseTo(2.5);
    expect(boxes.b.max.y).toBeCloseTo(1);
    view.dispose();
  });

  test("a moving composite's parts and the frame round a moving part are not bounds to snap against", () => {
    const document = doc(
      [
        { id: 'a', object: 'box', center: { x: 0, y: 0, z: 0 }, scale: { x: 3, y: 3, z: 3 } },
        { id: 'c', kind: 'cube', center: { x: 5, y: 0, z: 0 } },
      ],
      {
        layouts: [
          { id: 'inside', dim: '3d', elements: { b: { id: 'b', kind: 'cube', center: { x: 0, y: 0, z: 0 } } } },
        ],
        models: [{ id: 'm', dim: '3d', objects: { box: { id: 'box', kind: 'sphere', parts: 'inside' } } }],
      },
    );
    const view = renderer({
      ...document,
      layouts: document.layouts.map((layout) => (layout.id === 'root' ? { ...layout, model: 'm' } : layout)),
    });
    expect(Object.keys(view.itemBounds(['a'])).sort()).toEqual(['c']);
    expect(Object.keys(view.itemBounds(['a/b'])).sort()).toEqual(['c']);
    view.dispose();
  });

  test('a pick can skip items, so a drag sees what lies behind the bodies it moves', () => {
    const view = renderer(
      doc([
        { id: 'front', kind: 'cube', center: { x: 0, y: 0, z: 0 } },
        { id: 'back', kind: 'cube', center: { x: 0, y: -2, z: 0 }, scale: { x: 6, y: 1, z: 6 } },
      ]),
    );
    // The camera looks down at the front cube, and past it onto the broad back one below.
    const through = view.pick({ x: 400, y: 300 }, { skip: ['front'] });
    expect(view.pick({ x: 400, y: 300 }).item).toBe('front');
    expect(through.item).toBe('back');
    expect(view.pick({ x: 400, y: 300 }, { skip: ['front', 'back'] }).item).toBeUndefined();
    view.dispose();
  });

  test('a snapped point is marked in the snap colour, and an axis a drag is held to is drawn in its colour; both clear', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    view.snapPoint({ x: 1, y: 2, z: 3 });
    expect(view.snappedPoint).toEqual({ x: 1, y: 2, z: 3 });
    view.snapPoint(undefined);
    expect(view.snappedPoint).toBeUndefined();
    view.showAxisGuide({ origin: { x: 1, y: 0.5, z: 0 }, axis: 'z' });
    expect(view.axisGuide).toEqual({ origin: { x: 1, y: 0.5, z: 0 }, axis: 'z', color: '#3e63dd' });
    view.showAxisGuide(undefined);
    expect(view.axisGuide).toBeUndefined();
    view.snapPoint({ x: 0, y: 0, z: 0 });
    view.dispose();
    expect(view.snappedPoint).toBeUndefined();
  });

  test('faces a move is flush with are drawn in the snap colour, apart from the selected face, and cleared', () => {
    const engine = new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });
    const view = new SceneRenderer3D({ engine, theme: 'cad', background: '#ffffff', snap: '#f59e0b' });
    view.render(renderList(doc([{ id: 'b', kind: 'cube', center: { x: 3, y: 0.5, z: 0 } }])), CAMERA);
    expect(view.snapped).toEqual([]);
    view.snapFaces([{ key: 'b', normal: { x: -1, y: 0, z: 0 } }]);
    expect(view.snapped).toEqual([{ key: 'b', normal: { x: -1, y: 0, z: 0 }, color: '#f59e0b' }]);
    view.setSnapColor('#00ff00');
    expect(view.snapped[0]?.color).toBe('#00ff00');
    view.snapFaces([]);
    expect(view.snapped).toEqual([]);
    view.dispose();
  });

  test('the face arrow stands where it is put, along its face, and hides', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }]));
    expect(view.faceArrow).toBeUndefined();
    view.showFaceArrow({ point: { x: 0, y: 0.5, z: 0 }, normal: { x: 0, y: 1, z: 0 } });
    expect(view.faceArrow).toEqual({ point: { x: 0, y: 0.5, z: 0 }, normal: { x: 0, y: 1, z: 0 } });
    view.showFaceArrow({ point: { x: -0.5, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 } });
    expect(view.faceArrow).toEqual({ point: { x: -0.5, y: 0, z: 0 }, normal: { x: -1, y: 0, z: 0 } });
    view.showFaceArrow(undefined);
    expect(view.faceArrow).toBeUndefined();
    view.dispose();
  });

  test('empty space picks only a ground point', () => {
    const view = renderer(doc([{ id: 'a', kind: 'cube', center: { x: 20, y: 0, z: 0 } }]));
    const hit = view.pick({ x: 400, y: 300 });
    expect(hit.item).toBeUndefined();
    expect(hit.point?.y).toBeCloseTo(0);
    view.dispose();
  });

  test('through a composite frame, an element of its parts picks its composite/element key', () => {
    const document = doc([{ id: 'a', object: 'box', center: { x: 0, y: 0, z: 0 }, scale: { x: 3, y: 3, z: 3 } }], {
      layouts: [{ id: 'inside', dim: '3d', elements: { b: { id: 'b', kind: 'cube', center: { x: 0, y: 0, z: 0 } } } }],
      models: [{ id: 'm', dim: '3d', objects: { box: { id: 'box', kind: 'sphere', parts: 'inside' } } }],
    });
    const withModel: Scene.SceneDocument = {
      ...document,
      layouts: document.layouts.map((layout) => (layout.id === 'root' ? { ...layout, model: 'm' } : layout)),
    };
    const view = renderer(withModel);
    expect(view.pick({ x: 400, y: 300 })).toMatchObject({ item: 'a' });
    expect(view.pick({ x: 400, y: 300 }, { through: true })).toMatchObject({ item: 'a/b' });
    view.dispose();
  });

  test('each renderer draws its gizmos on a layer of its own, which outlives another renderer', () => {
    const elements: Scene.Element3D[] = [{ id: 'a', kind: 'cube', center: { x: 0, y: 0, z: 0 } }];
    const first = renderer(doc(elements));
    const second = renderer(doc(elements));
    first.attachGizmo('a', 'move', () => {});
    second.attachGizmo('a', 'move', () => {});
    expect(first.gizmoLayer).toBeDefined();
    expect(first.gizmoLayer).not.toBe(second.gizmoLayer);
    second.dispose();
    expect(first.gizmoLayer?.utilityLayerScene.isDisposed).toBe(false);
    first.dispose();
  });
});

describe('SceneRenderer3D neu ground', () => {
  const engine = () =>
    new NullEngine({
      renderWidth: 800,
      renderHeight: 600,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 1,
    });

  const camera: Scene.Camera3D = {
    target: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 30,
    distance: 10,
    fov: 0.8,
    projection: 'perspective',
  };
  const sceneOf = (elements: Record<string, Scene.Element3D>): Scene.SceneDocument => ({
    scenes: [{ id: 's', dim: '3d', layout: 'root', camera }],
    layouts: [{ id: 'root', dim: '3d', elements }],
    models: [],
  });

  test('the ground lies under the lowest solid body, not a see-through shell round it', () => {
    const document = sceneOf({
      shell: {
        id: 'shell',
        kind: 'sphere',
        center: { x: 0, y: 0, z: 0 },
        scale: { x: 8, y: 8, z: 8 },
        overrides: { fill: 'glass' },
      },
      body: { id: 'body', kind: 'cube', center: { x: 0, y: -1, z: 0 }, scale: { x: 1, y: 1, z: 1 } },
    });
    const view = new SceneRenderer3D({ engine: engine(), theme: 'neu-dark', background: '#ffffff' });
    view.render(renderList(document), camera);
    // Under the cube's foot at -1.5, not the shell's at -4.
    expect(view.groundLevel).toBeCloseTo(-1.5, 1);
    view.dispose();
  });

  test('Neu Light keeps the light ground under a dark app, and Neu Dark the dark under a light one', () => {
    const light = new SceneRenderer3D({ engine: engine(), theme: 'neu-light', mode: 'dark', background: '#ffffff' });
    expect(light.background).toBe(NEU_PALETTE.light.ground);
    light.dispose();
    const dark = new SceneRenderer3D({ engine: engine(), theme: 'neu-dark', mode: 'light', background: '#ffffff' });
    expect(dark.background).toBe(NEU_PALETTE.dark.ground);
    dark.dispose();
  });

  test('only solid bodies cast a contact shadow', () => {
    const body = { color: '#000000', kind: 'neu' as const, alpha: 1, edges: true };
    expect(castsNeuShadow(body, {})).toBe(true);
    expect(castsNeuShadow({ ...body, alpha: 0.4 }, {})).toBe(false);
    expect(castsNeuShadow(body, { frame: true })).toBe(false);
    expect(castsNeuShadow({ ...body, kind: 'standard' }, {})).toBe(false);
  });
});
