//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback, useMemo } from 'react';

import { Obj } from '@dxos/echo';
import { useObject, useObjectValue } from '@dxos/echo-react';
import type * as Drawing from '@dxos/plugin-illustrator/Drawing';
import { GRID_PITCH_RANGE, latticeGrid, namedStyles, styleClasses } from '@dxos/react-ui-canvas/headless';
import { Form, type FormFieldOverride } from '@dxos/react-ui-form';
import { DEFAULT_GRID, MAJOR_GRID_RATIO, Scene, type StyleClass } from '@dxos/scene';

import {
  canvasModel2D,
  deleteNamedStyle,
  namedStyleUses,
  openLayout2D,
  setLayoutLattice,
  setLayoutViewScale,
  withoutMode,
} from '#model';
import { Canvas, Settings } from '#types';

import { StyleClassList } from './StyleClassList.tsx';

const CanvasPropertiesSchema = Schema.Struct({
  lattice: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Lattice',
      description: 'Shapes snap to cells and links route along the gutters between them.',
    }),
  ),
  grid: Schema.optional(
    Schema.Number.check(Schema.isInt(), Schema.isBetween(GRID_PITCH_RANGE)).annotate({
      title: 'Grid size',
      description: 'Spacing of the minor grid, in px.',
    }),
  ),
  theme: Schema.optional(
    Settings.ThemeChoice.annotate({
      title: 'Theme',
      description: "How this drawing is drawn, for everyone; unset, each viewer's default.",
    }),
  ),
  styleSet: Schema.optional(
    Settings.StyleSetChoice.annotate({
      title: 'Style set',
      description: "Shapes and links in another style set than the theme's.",
    }),
  ),
  background: Schema.optional(
    Settings.BackgroundChoice.annotate({
      title: 'Background',
      description: "Another background than the theme's.",
    }),
  ),
  viewScale: Schema.optional(
    Scene.ViewScale.annotate({
      title: 'View scale',
      description: "How Views scale their contents: to fit, or by the grid's steps so its lines carry on.",
    }),
  ),
});

/** Unset, a select shows nothing rather than its description, which reads as a value. */
const FIELD_OVERRIDES: Record<string, FormFieldOverride> = {
  theme: { placeholder: '' },
  styleSet: { placeholder: '' },
  background: { placeholder: '' },
};

/** A stored id as a built-in choice; an id this host does not know (from a newer one) shows as unset. */
const isThemeChoice = Schema.is(Settings.ThemeChoice);
const isStyleSetChoice = Schema.is(Settings.StyleSetChoice);
const isBackgroundChoice = Schema.is(Settings.BackgroundChoice);

type CanvasPropertiesValues = Schema.Schema.Type<typeof CanvasPropertiesSchema>;

export type CanvasPropertiesProps = { drawing: Drawing.Drawing };

/** The drawing's canvas settings in the properties companion; renders nothing for another renderer's drawing. */
export const CanvasProperties = ({ drawing }: CanvasPropertiesProps) => {
  const [snapshot] = useObject(drawing.canvas);
  const canvas = snapshot ? drawing.canvas.target : undefined;
  return Canvas.isCanvas(canvas) ? <SceneCanvasProperties canvas={canvas} /> : null;
};

/** The grid an unset pitch shows: the one the canvas draws, the layout's own or else its lattice's. */
const defaultGrid = (layout: Scene.Layout2D | undefined): number =>
  layout?.grid ?? ((layout?.lattice && latticeGrid(layout.lattice, MAJOR_GRID_RATIO)) || DEFAULT_GRID);

const valuesOf = (
  record: Partial<Canvas.CanvasSettings> | undefined,
  layout: Scene.Layout2D | undefined,
): CanvasPropertiesValues => ({
  lattice: layout?.lattice !== undefined || undefined,
  grid: record?.grid ?? defaultGrid(layout),
  theme: isThemeChoice(record?.theme) ? record.theme : undefined,
  styleSet: isStyleSetChoice(record?.styleSet) ? record.styleSet : undefined,
  background: isBackgroundChoice(record?.background) ? record.background : undefined,
  viewScale: layout?.viewScale ?? 'fit',
});

/** A pitch left at what the form showed keeps its stored value, so an unset one follows the lattice as it toggles. */
const settingsOf = (
  next: CanvasPropertiesValues,
  stored: number | undefined,
  shown: number,
): Partial<Canvas.CanvasSettings> => ({
  lattice: next.lattice || undefined,
  grid: next.grid === shown ? stored : next.grid,
  theme: next.theme,
  styleSet: next.styleSet,
  background: next.background,
});

/** A `Canvas`'s settings and style classes; a class's uses are counted across its open scene's layouts. */
const SceneCanvasProperties = ({ canvas: subject }: { canvas: Canvas.Canvas }) => {
  const [canvas] = useObject(subject);
  // The layout is an object of its own, which a peer may change without touching the canvas.
  const layout = openLayout2D(subject);
  useObjectValue(layout);
  const values = valuesOf(canvas.settings, layout);
  // An autosave sends every field, so a layout field is written only when it differs from what the form showed.
  const { viewScale: shownScale, lattice: shownLattice } = values;
  const handleSave = useCallback(
    (next: CanvasPropertiesValues) => {
      // The lattice and the view scale are each layout's own, so they write the layouts rather than the settings.
      const layout = openLayout2D(subject);
      next.viewScale !== undefined && next.viewScale !== shownScale && setLayoutViewScale(subject, next.viewScale);
      const stored = subject.settings?.grid;
      const shown = stored ?? defaultGrid(layout);
      (next.lattice ?? false) !== (shownLattice ?? false) && setLayoutLattice(subject, next.lattice === true);
      Obj.update(subject, (subject) => {
        // ECHO stores no `undefined`, so an unset value removes its key.
        subject.settings = Object.fromEntries(
          Object.entries({ ...subject.settings, ...withoutMode(settingsOf(next, stored, shown)) }).filter(
            ([, value]) => value !== undefined,
          ),
        );
      });
    },
    [subject, shownScale, shownLattice],
  );
  // The style classes are the canvas model's named styles.
  const styleModel = canvasModel2D(subject);
  const model = useObjectValue(styleModel);
  const classes = useMemo(() => Object.values(styleClasses(model?.styles)), [model]);
  const uses = useMemo(() => namedStyleUses(subject), [canvas, subject]);
  const handleRename = useCallback(
    (id: string, name: string) => {
      const styles = styleClasses(styleModel?.styles);
      const styleClass = styles[id];
      if (styleModel && styleClass && styleClass.name !== name) {
        Obj.update(styleModel, (styleModel) => {
          styleModel.styles = namedStyles({ ...styles, [id]: { ...styleClass, name } });
        });
      }
    },
    [styleModel],
  );
  const handleDelete = useCallback((id: string) => deleteNamedStyle(subject, id), [subject]);
  return (
    <PropertiesView
      values={values}
      onSave={handleSave}
      classes={classes}
      uses={uses}
      onRename={handleRename}
      onDelete={handleDelete}
    />
  );
};

type PropertiesViewProps = {
  values: CanvasPropertiesValues;
  onSave: (next: CanvasPropertiesValues) => void;
  classes: StyleClass[];
  uses: Readonly<Record<string, number>>;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
};

const PropertiesView = ({ values, onSave, classes, uses, onRename, onDelete }: PropertiesViewProps) => (
  <>
    <Form.Root
      schema={CanvasPropertiesSchema}
      values={values}
      fieldOverrides={FIELD_OVERRIDES}
      autoSave
      onSave={onSave}
    >
      <Form.Fields />
    </Form.Root>
    <StyleClassList classes={classes} uses={uses} onRename={onRename} onDelete={onDelete} />
  </>
);

CanvasProperties.displayName = 'CanvasProperties';
