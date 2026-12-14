//
// Copyright 2026 DXOS.org
//

import { Obj, Ref } from '@dxos/echo';

import { withCurrentKind } from './element.ts';
import {
  type Element2D,
  type Element3D,
  Layout2D,
  Layout3D,
  type LayoutRecord,
  Model2D,
  Model3D,
  type ModelRecord,
  type Object2D,
  type Object3D,
  Scene2D,
  Scene3D,
  type SceneDocument,
  type SceneRecord,
  type StoredObject2D,
  type StoredObject3D,
} from './Scene.ts';

export type StoredScene = Scene2D | Scene3D;
export type StoredLayout = Layout2D | Layout3D;
export type StoredModel = Model2D | Model3D;

/** The ECHO objects a document makes, by their record ids; `root` is the first scene's. */
export type StoredDocument = {
  root: StoredScene;
  scenes: Map<string, StoredScene>;
  layouts: Map<string, StoredLayout>;
  models: Map<string, StoredModel>;
};

/** A deep copy free of ECHO proxies, so records read back are plain data. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const isStoredLayout = (value: unknown): value is StoredLayout =>
  Obj.instanceOf(Layout2D, value) || Obj.instanceOf(Layout3D, value);

const isStoredModel = (value: unknown): value is StoredModel =>
  Obj.instanceOf(Model2D, value) || Obj.instanceOf(Model3D, value);

/** The fields of `record` named by `keys` that are set, so an unset optional field is not stored as `undefined`. */
const defined = <T extends object, K extends keyof T>(record: T, keys: readonly K[]): Partial<Pick<T, K>> => {
  const fields: Partial<Pick<T, K>> = {};
  for (const key of keys) {
    if (record[key] !== undefined) {
      fields[key] = record[key];
    }
  }
  return fields;
};

/** The optional fields a layout record and its stored object share, 2D's modes included. */
const LAYOUT_FIELDS = ['name', 'styles', 'layers', 'kind', 'anonymous', 'arrange', 'props'] as const;
const LAYOUT_2D_FIELDS = [...LAYOUT_FIELDS, 'grid', 'lattice', 'constraints', 'viewScale'] as const;

const storeLayout = (record: LayoutRecord): StoredLayout =>
  record.dim === '2d'
    ? Obj.make(Layout2D, { key: record.id, ...defined(record, LAYOUT_2D_FIELDS), elements: record.elements })
    : Obj.make(Layout3D, { key: record.id, ...defined(record, LAYOUT_FIELDS), elements: record.elements });

const storeObject = <O extends Object2D | Object3D>(
  object: O,
  layouts: ReadonlyMap<string, StoredLayout>,
): Omit<O, 'parts'> & { parts?: Ref.Ref<StoredLayout> } => {
  const { parts, ...rest } = object;
  const target = parts === undefined ? undefined : layouts.get(parts);
  return target ? { ...rest, parts: Ref.make(target) } : rest;
};

const storeModel = (record: ModelRecord, layouts: ReadonlyMap<string, StoredLayout>): StoredModel => {
  if (record.dim === '2d') {
    const objects: Record<string, StoredObject2D> = {};
    for (const [key, object] of Object.entries(record.objects)) {
      objects[key] = storeObject(object, layouts);
    }
    return Obj.make(Model2D, { key: record.id, ...defined(record, ['name', 'styles']), objects });
  }
  const objects: Record<string, StoredObject3D> = {};
  for (const [key, object] of Object.entries(record.objects)) {
    objects[key] = storeObject(object, layouts);
  }
  return Obj.make(Model3D, { key: record.id, ...defined(record, ['name', 'styles']), objects });
};

const storeScene = (record: SceneRecord, layout: StoredLayout | undefined): StoredScene | undefined => {
  const { id, layout: _layout, ...rest } = record;
  if (rest.dim === '2d' && Obj.instanceOf(Layout2D, layout)) {
    const { dim: _dim, ...fields } = rest;
    return Obj.make(Scene2D, { ...fields, key: id, layout: Ref.make(layout) });
  }
  if (rest.dim === '3d' && Obj.instanceOf(Layout3D, layout)) {
    const { dim: _dim, ...fields } = rest;
    return Obj.make(Scene3D, { ...fields, key: id, layout: Ref.make(layout) });
  }
  return undefined;
};

/**
 * Makes one ECHO object per scene, layout and model (design call 20). Layouts and models reference each other (a
 * model's composite objects hold their parts layouts, a layout its model), so layouts are made first, then models,
 * and then each layout's model Ref is set; a scene, made last, holds a Ref to its layout. A scene whose layout is
 * missing or of the other dimension is not made.
 */
export const toEcho = (doc: SceneDocument): StoredDocument => {
  const layouts = new Map(doc.layouts.map((record) => [record.id, storeLayout(record)]));
  const models = new Map(doc.models.map((record) => [record.id, storeModel(record, layouts)]));
  for (const record of doc.layouts) {
    const layout = layouts.get(record.id);
    const model = record.model === undefined ? undefined : models.get(record.model);
    if (layout && model) {
      Obj.update(layout, (layout) => {
        layout.model = Ref.make(model);
      });
    }
  }
  const scenes = new Map<string, StoredScene>();
  for (const record of doc.scenes) {
    const scene = storeScene(record, layouts.get(record.layout));
    scene && scenes.set(record.id, scene);
  }
  const root = doc.scenes[0] && scenes.get(doc.scenes[0].id);
  if (!root) {
    throw new Error('A scene document needs a root scene over a layout of its dimension.');
  }
  return { root, scenes, layouts, models };
};

const readObject = <O extends StoredObject2D | StoredObject3D>({
  parts,
  ...object
}: O): { record: Omit<O, 'parts'> & { parts?: string }; parts?: StoredLayout } => {
  const target = parts?.target;
  return isStoredLayout(target)
    ? { record: { ...plain(object), parts: target.key }, parts: target }
    : { record: plain(object) };
};

const readScene = (scene: StoredScene): SceneRecord => {
  const layout = scene.layout.target;
  const base = plain({ id: scene.key, name: scene.name, theme: scene.theme });
  return Obj.instanceOf(Scene2D, scene)
    ? { ...base, dim: '2d', layout: layout?.key ?? '', camera: plain(scene.camera) }
    : { ...base, dim: '3d', layout: layout?.key ?? '', camera: plain(scene.camera) };
};

/**
 * Reads scenes, layouts and models back into record form: the scenes given, in order, and every layout and model
 * they reach, then any of `layouts` and `models` they do not (a canvas's unused layouts, say), each once.
 */
export const readDocument = ({
  scenes,
  layouts: extraLayouts = [],
  models: extraModels = [],
}: {
  scenes: readonly StoredScene[];
  layouts?: readonly StoredLayout[];
  models?: readonly StoredModel[];
}): SceneDocument => {
  const layouts: LayoutRecord[] = [];
  const models: ModelRecord[] = [];
  const seenLayouts = new Set<string>();
  const seenModels = new Set<string>();

  const visitModel = (model: StoredModel) => {
    if (seenModels.has(model.key)) {
      return;
    }
    seenModels.add(model.key);
    const name = plain(defined(model, ['name', 'styles']));
    const reached: StoredLayout[] = [];
    if (Obj.instanceOf(Model2D, model)) {
      const objects: Record<string, Object2D> = {};
      for (const [key, object] of Object.entries(model.objects)) {
        const { record, parts } = readObject(object);
        objects[key] = record;
        parts && reached.push(parts);
      }
      models.push({ id: model.key, dim: '2d', ...name, objects });
    } else {
      const objects: Record<string, Object3D> = {};
      for (const [key, object] of Object.entries(model.objects)) {
        const { record, parts } = readObject(object);
        objects[key] = record;
        parts && reached.push(parts);
      }
      models.push({ id: model.key, dim: '3d', ...name, objects });
    }
    reached.forEach(visitLayout);
  };

  const visitLayout = (layout: StoredLayout) => {
    if (seenLayouts.has(layout.key)) {
      return;
    }
    seenLayouts.add(layout.key);
    const target = layout.model?.target;
    const model = isStoredModel(target) ? target : undefined;
    const base = { id: layout.key, ...(model ? { model: model.key } : {}) };
    if (Obj.instanceOf(Layout2D, layout)) {
      // A stored layout keeps the type name an element was written with, so a renamed type is read as its current
      // name here: this is the one place every reader of a stored drawing goes through.
      const stored: Record<string, Element2D> = plain({ ...layout.elements });
      const elements: Record<string, Element2D> = Object.fromEntries(
        Object.entries(stored).map(([id, element]) => [id, withCurrentKind(element)]),
      );
      layouts.push({ ...base, ...plain(defined(layout, LAYOUT_2D_FIELDS)), dim: '2d', elements });
    } else {
      const elements: Record<string, Element3D> = plain({ ...layout.elements });
      layouts.push({ ...base, ...plain(defined(layout, LAYOUT_FIELDS)), dim: '3d', elements });
    }
    model && visitModel(model);
  };

  for (const scene of scenes) {
    const layout = scene.layout.target;
    isStoredLayout(layout) && visitLayout(layout);
  }
  extraLayouts.forEach(visitLayout);
  extraModels.forEach(visitModel);
  return { scenes: scenes.map(readScene), layouts, models };
};

/** Reads a scene, its layout, and every loaded model and parts layout they reach, back into record form. */
export const fromEcho = (root: StoredScene): SceneDocument => readDocument({ scenes: [root] });
