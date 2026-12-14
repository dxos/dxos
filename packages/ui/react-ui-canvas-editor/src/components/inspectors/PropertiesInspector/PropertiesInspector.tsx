//
// Copyright 2026 DXOS.org
//

//
// Property panel for the selection: a schema-driven form over the properties every selected element
// declares alike (one element: its whole schema; a node's from its registry definition), so every field
// a type has is editable without a per-type form. Values the elements disagree on show as mixed; an edit
// writes only the changed fields, to every element, as one batch of `update` intents.
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import type * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';
import * as SchemaAST from 'effect/SchemaAST';
import React, { useCallback, useMemo } from 'react';

import { type Database } from '@dxos/echo';
import {
  type CanvasAtoms,
  type DrawScene,
  HULL_FONT_SIZE,
  type LinkRegistry,
  NO_STYLES,
  type NodeRegistry,
  SCENE_OVERLAY_ATTRIBUTE,
  SHAPE_RECIPES,
  type ShapeRecipe,
  type ViewOption,
  bareNode,
  chainEdits,
  classedLink,
  classedNode,
  commonSchema,
  defaultLinkRegistry,
  defaultNodeRegistry,
  elementLayer,
  flipLink,
  getElement,
  mergeValues,
  nodeDef,
  patchValues,
  portsPerSideOf,
  resolveStyle,
  retypeLink,
  shapeRecipe,
  splitClassEdit,
  templateComposite,
  updateElement,
  useRegistry,
  viewLayers,
} from '@dxos/react-ui-canvas';
import {
  Form,
  type FormFieldMap,
  type FormFieldOverride,
  type FormFieldRenderer,
  type FormUpdateMeta,
  type RefFieldDataProps,
} from '@dxos/react-ui-form';
import * as Input from '@dxos/react-ui/Input';
import {
  BaseNode,
  DEFAULT_GRID,
  type Element,
  type Layer,
  Link,
  type LinkEnds,
  LinkPath,
  Marker,
  type Node,
  ShapeNode,
  type Style2D,
  type StyleClass,
  type StyleMap,
  isHullNode,
  isInstanceNode,
  isLink,
  isNoteNode,
  isShapeNode,
  isViewNode,
  linkMarkers,
  linkPath,
  nodePadding,
  showsContents,
} from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { OutlineStyleField, STYLE_FIELD_OVERRIDES, STYLE_FIELDS, TextColorField } from '../../StyleGrid/index.ts';
import { type InspectorProps } from '../types.ts';
import { AlignField } from './AlignField.tsx';
import { StyleClassesContext } from './ClassField.tsx';
import { FontField, FontSizeField } from './FontField.tsx';
import { FrameField } from './FrameField.tsx';
import { GeometryField } from './GeometryField.tsx';
import { HullField } from './HullField.tsx';
import { LayerClassField, LayersContext } from './LayerField.tsx';
import {
  DashMemory,
  type FrameDefaults,
  FrameDefaultsContext,
  FrameTogglesField,
  LineStyleField,
} from './LineStyleField.tsx';
import { EndsField, FlipLinksContext } from './MarkerField.tsx';
import { OptionalPartsContext, PartsField } from './PartsField.tsx';
import { PolygonFitField } from './PolygonFitField.tsx';
import { LinkVariantsContext, VariantField } from './VariantField.tsx';
import { ViewField, ViewOptionsContext } from './ViewField.tsx';

/** Identity, ordering and geometry lists are the surface's, not the user's; so is a diagram shape's DSL form. */
// `exposed` is Group's to set (each inner node a crossing link reaches), so its ports keep those links attached.
// `composite`, `bind`, `optional`, `hidden`, `grow` and `follows` say how a tool's Object is put together: they are
// written in the template, not set on a shape. `partOverrides` is where a part's switch writes (`PartsField`), and
// is shown only for an Instance whose Object has an optional part. A solid's `op` and `operands` are Join's and
// Subtract's to write, and its `rings` are worked out from them.
const HIDDEN = [
  'id',
  'kind',
  'z',
  'ports',
  'points',
  'bends',
  'op',
  'operands',
  'rings',
  'source',
  'target',
  'element',
  'heading',
  'connector',
  'exposed',
  'partOverrides',
  'composite',
  'bind',
  'optional',
  'hidden',
  'grow',
  'follows',
  'parent',
  'group',
  'hullInset',
];

/**
 * A string list as one entry per line: a UML compartment reads as a block of text, so a textarea
 * beats the generic array field's row of inputs. Blank lines survive while typing (they round-trip
 * through split/join) and are dropped on blur, when the form saves.
 */
export const LinesField: FormFieldRenderer = ({ type, label, jsonPath, readonly, getValue, onValueChange, onBlur }) => {
  const lines: string[] = getValue() ?? [];
  return (
    <Form.Field path={jsonPath} label={label} readonly={readonly}>
      <Input.Textarea
        rows={4}
        classNames='font-mono'
        disabled={!!readonly}
        value={lines.join('\n')}
        onChange={(event) => onValueChange(type, event.target.value.split('\n'))}
        onBlur={(event) => {
          onValueChange(
            type,
            lines.map((line) => line.trim()).filter((line) => line.length > 0),
          );
          onBlur(event);
        }}
      />
    </Form.Field>
  );
};

/** Renderers by field path the panel always uses (the style grid); node types add their own (`NodeDef.fields`). */
export const DEFAULT_FIELDS: FormFieldMap = {
  ...STYLE_FIELDS,
  'overrides.align': AlignField,
  'overrides.font': FontField,
  'overrides.textColor': TextColorField,
  'overrides.stroke': LineStyleField,
  'overrides.fill': FrameTogglesField,
  'tail': EndsField,
  'center': GeometryField,
  'rotation': FrameField,
  'params.fit': PolygonFitField,
  'shape': HullField,
  'scene': ViewField,
  'layer': LayerClassField,
  'path': VariantField,
  'partOverrides': PartsField,
};

const { path: linkPathField, ...linkFields } = Link.fields;

/** A link's form: its own schema, with how it runs leading the fields, where the panel shows the variant. */
const LinkForm: Schema.Codec<any, any> = Schema.Struct({ path: linkPathField, ...linkFields });

const isLinkPath = Schema.is(LinkPath);
const isMarker = Schema.is(Marker);

/** A marker a form wrote, or the link's own where the form wrote none; anything else is no marker. */
const marker = (value: unknown) => (isMarker(value) ? value : undefined);

/**
 * A parametric shape's form: its recipe as a choice among those known, and the recipe's parameters as numbers of
 * their own, where the stored schema has them as a record the form could not name.
 */
const shapeSchema = (recipe: ShapeRecipe): Schema.Codec<any, any> =>
  Schema.Struct({
    ...ShapeNode.fields,
    recipe: Schema.Literals(SHAPE_RECIPES.map(({ id }) => id)).annotate({ title: 'Shape' }),
    params: Schema.optional(
      Schema.Struct(
        Object.fromEntries(
          recipe.params.map((param) => [param.id, Schema.optional(Schema.Number.annotate({ title: param.title }))]),
        ),
      ).annotate({ title: recipe.name }),
    ),
  });

/** The recipe of a shape this build can draw; undefined for any other element. */
const recipeOf = (element: Element): ShapeRecipe | undefined =>
  !isLink(element) && isShapeNode(element) ? shapeRecipe(element.recipe) : undefined;

/** An element's own schema; a node kind the registry does not know gets the core base's (`BaseNode`). */
const schemaOf = (nodes: NodeRegistry, element: Element): Schema.Codec<any, any> => {
  const recipe = recipeOf(element);
  return recipe ? shapeSchema(recipe) : isLink(element) ? LinkForm : (nodeDef(nodes, element)?.schema ?? BaseNode);
};

/** A shape's parameters as its recipe reads them: those stored, and the recipe's default for each that is not. */
const shapeParams = (recipe: ShapeRecipe, params: Readonly<Record<string, number>> | undefined) =>
  Object.fromEntries(recipe.params.map((param) => [param.id, params?.[param.id] ?? param.default]));

/** A shape's `params` as the form shows them: a parameter left to its recipe's default shows that default, not an empty field. */
const shownParams = (element: Node): { params?: Record<string, number> } => {
  const recipe = recipeOf(element);
  return recipe && isShapeNode(element) ? { params: shapeParams(recipe, element.params) } : {};
};

/**
 * A node's text padding as it is drawn, in scene px: unless set, a cell of the drawing's minor `grid` either side,
 * and above and below half a cell for a label or a whole one for a text node, whose lines start at its frame's top.
 */
const shownPadding = (element: Node, grid: number): { x: number; y: number } => ({
  x: grid,
  y: isNoteNode(element) ? grid : grid / 2,
  ...nodePadding(element),
});

/** The range and step the panel offers for each of a recipe's parameters: a share steps finely, a length or count by one. */
const shapeOverrides = (recipe: ShapeRecipe): Record<string, FormFieldOverride> =>
  Object.fromEntries(
    recipe.params.map(({ id, unit, min, max }) => [
      `params.${id}`,
      { min, max, step: unit === 'px' || unit === 'count' ? 1 : 0.05 },
    ]),
  );

/**
 * Where a kind places its text unless styled otherwise: a note from the top left, a hull's name in its corner, a
 * label in the middle.
 */
const textAlign = (node: Node): Pick<Style2D, 'align' | 'valign'> =>
  isNoteNode(node) || isHullNode(node) ? { align: 'left', valign: 'top' } : { align: 'center', valign: 'middle' };

/** The size a kind draws its text at unless styled otherwise, where that is not a shape label's: a hull's name is a caption. */
const textSize = (node: Node): Pick<Style2D, 'fontSize'> => (isHullNode(node) ? { fontSize: HULL_FONT_SIZE } : {});

/** A node as the view draws it: its named style's look under its own, and its kind's fill and border where it sets none. */
const drawnNode = (nodes: NodeRegistry, node: Node, styles: StyleMap): Node =>
  bareNode(classedNode(node, styles), nodeDef(nodes, node));

/**
 * What the form shows for an element: what the view draws, so its named style's look, an unset fill, corner, path or
 * Show contents read as they look and an unset port count as the kind's.
 */
const formValues = (
  nodes: NodeRegistry,
  element: Element,
  styles: StyleMap,
  layers: readonly Layer[],
  grid: number,
): Record<string, unknown> =>
  isLink(element)
    ? {
        ...element,
        path: linkPath(element),
        layer: elementLayer(element, layers),
        overrides: classedLink(element, styles).overrides,
      }
    : {
        ...element,
        layer: elementLayer(element, layers),
        overrides: {
          ...textAlign(element),
          ...textSize(element),
          ...resolveStyle(drawnNode(nodes, element, styles).overrides),
        },
        portsPerSide: portsPerSideOf(nodes, element),
        ...(isViewNode(element) ? { link: { ...element.link, contents: showsContents(element) } } : {}),
        ...shownParams(element),
        padding: shownPadding(element, grid),
      };

/**
 * How the panel presents fields. Ranges are the editor's, not the model's: a check on the stored schema would
 * make a record outside them (an older or imported scene) fail validation and drop out of the scene.
 */
const FIELD_OVERRIDES: Record<string, FormFieldOverride> = {
  ...STYLE_FIELD_OVERRIDES,
  // The named style is the class, edited in the layer's row (`LayerClassField`).
  'style': { hidden: true },
  'overrides.stroke': { label: 'Line style' },
  // Drawn with the fill's toggle by `FrameTogglesField`.
  'overrides.corners': { hidden: true },
  'overrides.guide': { hidden: true },
  // Drawn beside the line style by `LineStyleField`.
  'overrides.lineWidth': { hidden: true },
  // A diagram's scale, which no shape of the canvas draws by.
  'overrides.weight': { hidden: true },
  'overrides.valign': { hidden: true },
  'overrides.fontSize': { hidden: true },
  'path': { label: 'Type' },
  // Drawn beside the tail's marker by `EndsField`.
  'head': { hidden: true },
  // Drawn beside the rotation by `FrameField`, and beside the centre by `GeometryField`.
  'portsPerSide': { hidden: true },
  'size': { hidden: true },
  // Points, stepped as a font size is.
  'padding.x': { min: 0, max: 96, step: 1 },
  'padding.y': { min: 0, max: 96, step: 1 },
  // Drawn beside the hull's border by `HullField`.
  'inset': { hidden: true },
  'scene': { label: 'View' },
  'layer': { label: 'Layer' },
  // An extension kind's own fields, whatever the kind.
  'data': { label: 'Custom' },
};

/**
 * The key a group's open state is stored under by a viewer who last saw the group at its earlier path (the look at
 * `style`, a link's ends at `ends`), so a group left closed there is still closed.
 */
const STORED_GROUPS: Readonly<Record<string, string>> = { overrides: 'style', tail: 'ends' };

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** The selection by kind, e.g. "3 nodes, 2 links". */
const describeSelection = (elements: readonly Element[]) => {
  const links = elements.filter(isLink).length;
  const nodes = elements.length - links;
  return [nodes > 0 && plural(nodes, 'node'), links > 0 && plural(links, 'link')].filter(Boolean).join(', ');
};

export type PropertiesInspectorProps = InspectorProps & {
  draw: DrawScene;
  atoms: CanvasAtoms;
  nodes?: NodeRegistry;
  /** The link variants the panel offers; the engine's own unless a host adds to them. */
  linkTypes?: LinkRegistry;
  fields?: FormFieldMap;
  /** The database a reference field picks from; without it reference fields are read-only. */
  db?: Database.Database;
  /** Narrows a reference field's candidates (e.g. to objects of one kind). */
  getOptions?: RefFieldDataProps['getOptions'];
  /** A host's per-selection field overrides (e.g. a field it allows only in some states), over the panel's own. */
  overrides?: (elements: readonly Element[]) => Record<string, FormFieldOverride>;
  /** The scenes a scene shape may open (`viewOptions`); without them its scene is not editable here. */
  viewOptions?: readonly ViewOption[];
  /** The drawing's style classes (`DrawState.styles`); without them elements take no class. */
  styles?: Atom.Writable<StyleMap>;
  /** The drawing's minor grid pitch in scene px, which a text's unset padding is drawn by; the default grid's unset. */
  grid?: number;
  /** Whether each group (`overrides`, `center`, …) is open, by path, for a host that keeps it; unset, a group is open. */
  groups?: Readonly<Record<string, boolean>>;
  onGroupsChange?: (groups: Record<string, boolean>) => void;
  /** One group's fields alone (`overrides`, the look), without its heading, for a narrower editor; all when unset. */
  group?: string;
};

/** The selection's properties, as one form; read-only too where the projection cannot `update`. */
export const PropertiesInspector = ({
  classNames,
  draw,
  atoms,
  nodes = defaultNodeRegistry,
  linkTypes = defaultLinkRegistry,
  fields,
  readonly: readonlyProp = false,
  db,
  getOptions,
  overrides,
  viewOptions,
  styles,
  grid = DEFAULT_GRID,
  groups,
  onGroupsChange,
  group,
}: PropertiesInspectorProps) => {
  const registry = useRegistry();
  const scene = useAtomValue(draw.scene);
  const selection = useAtomValue(atoms.selection);
  const elements = useMemo(() => [...selection].flatMap((id) => getElement(scene, id) ?? []), [scene, selection]);
  const readonly = readonlyProp || !draw.capabilities.update;
  const styleMap = useAtomValue(styles ?? NO_STYLES);
  const layers = useMemo(() => viewLayers(scene), [scene]);

  // Keyed by the selected kinds, so the schema (and the form built on it) holds while values change under it.
  // A shape's form is its recipe's, so two recipes are two kinds here.
  const typesKey = [
    ...new Set(
      elements.map((element) =>
        !isLink(element) && isShapeNode(element) ? `${element.kind}:${element.recipe}` : element.kind,
      ),
    ),
  ]
    .sort()
    .join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const schema = useMemo(() => commonSchema(elements.map((element) => schemaOf(nodes, element))), [typesKey, nodes]);
  // A shape's text names it, so its label leads, ahead of the shared fields (its look) its kind's own fields follow;
  // a link's caption is already ahead of its look. An extension kind's own fields (`data`) come last, after everything
  // the shape shares with the core's.
  const fieldOrder = useMemo(() => {
    const names =
      schema && SchemaAST.isObjects(schema.ast) ? schema.ast.propertySignatures.map(({ name }) => String(name)) : [];
    const style = names.indexOf('overrides');
    const labelled =
      style >= 0 && names.indexOf('label') > style
        ? [
            ...names.slice(0, style).filter((name) => name !== 'label'),
            'label',
            ...names.slice(style).filter((name) => name !== 'label'),
          ]
        : names;
    const last = [...labelled.filter((name) => name !== 'data'), ...labelled.filter((name) => name === 'data')];
    // The space round a label is a setting of the label, so it follows it.
    const label = last.indexOf('label');
    const ordered =
      label >= 0 && last.includes('padding')
        ? [
            ...last.slice(0, label + 1).filter((name) => name !== 'padding'),
            'padding',
            ...last.slice(label + 1).filter((name) => name !== 'padding'),
          ]
        : last;
    return ordered.some((name, index) => name !== names[index]) ? ordered : undefined;
  }, [schema]);
  const { values, fieldOverrides } = useMemo(() => {
    const shown = elements.map((element) => formValues(nodes, element, styleMap, layers, grid));
    const recipes = [...new Set(elements.map(recipeOf))].flatMap((recipe) => (recipe ? [recipe] : []));
    const { values, mixed } = mergeValues(shown, Object.keys(shown[0] ?? {}));
    // A value the elements disagree on shows as indeterminate until it is edited, then applies to all of them.
    const fieldOverrides: Record<string, FormFieldOverride> = {
      ...FIELD_OVERRIDES,
      ...(viewOptions ? {} : { scene: { hidden: true } }),
      // A link has no font face, so its size is not drawn by `FontField` and needs its own row.
      ...(elements.some(isLink) ? { 'overrides.fontSize': {} } : {}),
      // Text is all a note draws, so its colour is a setting of its own there, and it has no frame or line to style; a
      // shape's label takes its shape's colour.
      ...(elements.every((element) => !isLink(element) && isNoteNode(element))
        ? { 'overrides.stroke': { hidden: true }, 'overrides.fill': { hidden: true } }
        : { 'overrides.textColor': { hidden: true } }),
      // Shapes of one recipe share its parameters' ranges; of several, each parameter is offered as the form finds it.
      ...(recipes.length === 1 ? shapeOverrides(recipes[0]) : {}),
      ...overrides?.(elements),
    };
    for (const path of mixed) {
      fieldOverrides[path] = { ...fieldOverrides[path], indeterminate: true };
    }
    // Only a group reads these, so every top-level field may carry them; a link's ends are a group at `tail`, which
    // a link with a head alone has no value at.
    if (onGroupsChange) {
      for (const path of new Set([...Object.keys(values), ...(elements.some(isLink) ? ['tail'] : [])])) {
        fieldOverrides[path] = {
          ...fieldOverrides[path],
          open: groups?.[path] ?? groups?.[STORED_GROUPS[path] ?? path],
          onOpenChange: (open) => onGroupsChange({ ...groups, [path]: open }),
        };
      }
    }
    return { values, fieldOverrides };
  }, [elements, nodes, overrides, viewOptions, styles, styleMap, layers, grid, groups, onGroupsChange]);

  const onSave = useCallback(
    (values: Record<string, unknown>, { changed }: FormUpdateMeta<Record<string, unknown>>) => {
      const paths = Object.keys(changed).filter((path) => changed[path as keyof typeof changed]);
      // A classed element's look is its class's: an edit of it restyles the class, and so every element deriving it.
      const classes: Record<string, StyleClass> = {};
      // The markers set here are the ones the next link drawn takes.
      let ends: LinkEnds | undefined;
      const edits = elements.map((element) => {
        const shown = formValues(nodes, element, styleMap, layers, grid);
        // The element's own look as the base, so a field the panel shows resolved (an unset corner as on) is not written.
        const patched = patchValues({ ...shown, overrides: element.overrides }, values, paths);
        // A link's path changes with its control points (`retypeLink`), which a field update would leave behind.
        const { path: picked, ...fields } = patched;
        const patch = isLink(element) ? fields : patched;
        if (isLink(element) && ('tail' in patch || 'head' in patch)) {
          ends = linkMarkers({
            tail: marker('tail' in patch ? patch.tail : element.tail),
            head: marker('head' in patch ? patch.head : element.head),
          });
        }
        const retype = isLink(element) && isLinkPath(picked) ? [retypeLink(element.id, picked)] : [];
        const write = (next: Record<string, unknown>) =>
          chainEdits([...retype, ...(Object.keys(next).length > 0 ? [updateElement(element.id, next)] : [])]);
        const styleClass = styles && element.style ? (classes[element.style] ?? styleMap[element.style]) : undefined;
        // Taking a class drops the element's own look, so it derives the class's whole rather than in part.
        if (typeof patch.style === 'string') {
          return write({ ...patch, overrides: undefined });
        }
        if (!styleClass || !('overrides' in patch)) {
          return write(patch);
        }
        // A link's look is the common base of its class's style; a node's, the whole of it.
        const look = isLink(element)
          ? classedLink(element, styleMap).overrides
          : resolveStyle(drawnNode(nodes, element, styleMap).overrides);
        const split = splitClassEdit(look, patch.overrides, styleClass.style ?? {}, element.overrides);
        classes[styleClass.id] = { ...styleClass, style: split.classLook };
        return write({ ...patch, overrides: split.own });
      });
      if (styles && Object.keys(classes).length > 0) {
        registry.set(styles, { ...styleMap, ...classes });
      }
      draw.apply(chainEdits(edits));
      if (ends) {
        registry.set(atoms.linkEnds, ends);
      }
    },
    [draw, elements, nodes, styles, styleMap, layers, grid, registry, atoms.linkEnds],
  );

  // Reverses every selected link (source and target swap; an arrow comes to point the other way), as one batch.
  const links = useMemo(() => elements.filter(isLink), [elements]);
  const onFlip = useCallback(() => {
    draw.apply(chainEdits(links.map((link) => updateElement(link.id, flipLink(link)))));
    // A spline's control points run the other way after a flip, so a selected point's index names another one.
    registry.set(atoms.point, undefined);
  }, [draw, links, registry, atoms.point]);
  // Every selected element is a link: only then does flipping mean anything.
  const onlyLinks = links.length > 0 && links.length === elements.length;
  const flip = !readonly && onlyLinks ? onFlip : undefined;
  // An Instance of a tool's Object shows a switch for each part its template marks optional (`PartsField`). Every
  // other selection keeps `partOverrides` out of the panel, where there is nothing in it to set.
  const optionalParts = useMemo(() => {
    const [element] = elements;
    if (elements.length !== 1 || !element || isLink(element) || !isInstanceNode(element)) {
      return [];
    }
    const definition = templateComposite(nodes, element.composite);
    return Object.values(definition?.nodes ?? {}).filter((part) => part.optional === true);
  }, [elements, nodes]);
  const exclude = useMemo(
    () => (optionalParts.length > 0 ? HIDDEN.filter((name) => name !== 'partOverrides') : HIDDEN),
    [optionalParts],
  );
  // What turning Fill or Border on writes: a kind that draws one unset needs none stated, a bare or outline kind does.
  const frameDefaults = useMemo<FrameDefaults>(() => {
    const defs = elements.flatMap((element) => (isLink(element) ? [] : [nodeDef(nodes, element)]));
    return {
      ...(defs.some((def) => def?.bare || def?.outline) ? { fill: 'solid' } : {}),
      ...(defs.some((def) => def?.bare) ? { stroke: 'solid' } : {}),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typesKey, nodes]);

  // The selected node types' own renderers over the panel's; a host's `fields` win over both. One style picker for
  // every kind: its fill rows only when every element is a node, since a link has a colour but no fill.
  const fieldMap = useMemo(
    () => ({
      ...DEFAULT_FIELDS,
      ...(elements.some(isLink) ? { 'overrides.color': OutlineStyleField, 'overrides.fontSize': FontSizeField } : {}),
      ...Object.assign(
        {},
        ...elements.map((element) => (isLink(element) ? {} : (nodeDef(nodes, element)?.fields ?? {}))),
      ),
      ...fields,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [typesKey, nodes, fields],
  );

  // Nothing to edit: the host hides the inspector (and its section) rather than show an empty one.
  if (elements.length === 0) {
    return null;
  }

  const summary = elements.length > 1 && `${describeSelection(elements)}${schema ? '' : ' — no shared properties'}`;
  return (
    <div className={mx(classNames)} data-testid='properties' {...{ [SCENE_OVERLAY_ATTRIBUTE]: true }}>
      {schema && (
        <OptionalPartsContext.Provider value={optionalParts}>
          <LinkVariantsContext.Provider value={linkTypes}>
            <FlipLinksContext.Provider value={flip}>
              <LayersContext.Provider value={layers}>
                <StyleClassesContext.Provider value={styles ? styleMap : undefined}>
                  <ViewOptionsContext.Provider value={viewOptions ?? []}>
                    <FrameDefaultsContext.Provider value={frameDefaults}>
                      <Form.Root
                        key={[...selection].join()}
                        schema={schema}
                        values={values}
                        fieldOverrides={fieldOverrides}
                        fieldMap={fieldMap}
                        db={db}
                        getOptions={getOptions}
                        readonly={readonly}
                        autoSave
                        // A typed value writes the scene once, when the field blurs, not on every keystroke.
                        commitOn='blur'
                        onSave={onSave}
                      >
                        <DashMemory>
                          {/* The inspector panel scrolls its sections together, so the form keeps no scroll of its own. */}
                          <Form.Viewport scroll={false}>
                            <Form.Content>
                              {group ? (
                                <Form.Fields path={group} />
                              ) : (
                                <Form.Fields exclude={exclude} sort={fieldOrder} />
                              )}
                            </Form.Content>
                          </Form.Viewport>
                        </DashMemory>
                      </Form.Root>
                    </FrameDefaultsContext.Provider>
                  </ViewOptionsContext.Provider>
                </StyleClassesContext.Provider>
              </LayersContext.Provider>
            </FlipLinksContext.Provider>
          </LinkVariantsContext.Provider>
        </OptionalPartsContext.Provider>
      )}
      {summary && (
        <p className='p-2 text-center text-sm text-fg-muted' data-testid='properties-summary'>
          {summary}
        </p>
      )}
    </div>
  );
};
