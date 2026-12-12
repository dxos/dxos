//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { type PropsWithChildren, createContext, useContext, useMemo, useState } from 'react';

import { BooleanField, Form, type FormFieldRenderer, SelectControl, useFormFieldState } from '@dxos/react-ui-form';
import { translationKey as formTranslationKey } from '@dxos/react-ui-form/translations';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import { Corners, type Dash, DASHES, Fill, LineStyle, Stroke, strokeDash } from '@dxos/scene';

import { StyleSwitch } from '../../StyleGrid/index.ts';

/** Unset: the style set's own line for the element (`borderStyle`), stored as no value. */
const DEFAULT_VALUE = 'default';

const LINE_STYLE_ITEMS = [
  { value: DEFAULT_VALUE, label: 'Default' },
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
];

const isStroke = Schema.is(Stroke);

/**
 * The dash a border was last shown with, kept while the border is off: `stroke` holds the dash or `none`, never both,
 * so turning the border back on has nowhere else to find the line it had.
 */
type DashMemoryValue = { dash?: Dash; remember: (dash: Dash | undefined) => void };
const DashMemoryContext = createContext<DashMemoryValue>({ remember: () => {} });

/** Holds the border's last dash for the form under it; mounted per selection, so one selection's never reaches another. */
export const DashMemory = ({ children }: PropsWithChildren) => {
  const [dash, remember] = useState<Dash>();
  const memory = useMemo(() => ({ dash, remember }), [dash]);
  return <DashMemoryContext.Provider value={memory}>{children}</DashMemoryContext.Provider>;
};

/**
 * What turning a frame toggle on writes, from the selected kinds: nothing where every kind draws its fill or border
 * unset, so the field is cleared, and `solid` where one draws none unless its look asks (a bare or outline kind).
 */
export type FrameDefaults = { fill?: Fill; stroke?: Stroke };
export const FrameDefaultsContext = createContext<FrameDefaults>({});

const LINE_WIDTH = { min: 1, max: 32, step: 1 };

/** The line's or border's width in px; unset is the look's own, shown as an empty field, and widths that differ as mixed. */
const LineWidthControl = ({ path, readonly }: { path: string[]; readonly?: boolean }) => {
  const { t } = Hooks.useTranslation(formTranslationKey);
  const field = useFormFieldState('LineWidthControl', path);
  const width: unknown = field.getValue();
  return (
    <Form.Field path={path.join('.')} label='Width' readonly={readonly}>
      <Input.Number
        disabled={!!readonly}
        {...LINE_WIDTH}
        formatOptions={{ maximumFractionDigits: 1 }}
        placeholder={field.getStatus().indeterminate ? t('indeterminate.placeholder') : 'Default'}
        value={typeof width === 'number' ? String(width) : ''}
        onValueChange={(_, next) => {
          // A stepper press never blurs, so each value commits itself; cleared, the look's own width draws.
          field.onValueChange(LineStyle.fields.lineWidth.ast, Number.isNaN(next) ? undefined : next);
          field.onBlur();
        }}
      />
    </Form.Field>
  );
};

/**
 * The line style, rendered at `overrides.stroke` with the line's width beside it (`overrides.lineWidth` is hidden),
 * and `Default` (unset) as an option, as the font field offers the body face. A border that is off shows the dash it
 * last had, which turning it on restores.
 */
export const LineStyleField: FormFieldRenderer = ({ jsonPath, label, readonly }) => {
  const path = (jsonPath ?? 'overrides.stroke').split('.');
  const field = useFormFieldState('LineStyleField', path);
  const memory = useContext(DashMemoryContext);
  const value: unknown = field.getValue();
  const dash = (isStroke(value) ? strokeDash(value) : undefined) ?? (value === 'none' ? memory.dash : undefined);
  return (
    <Layout.Container
      layout='row'
      gutter='inherit'
      align='start'
      gap='md'
      columns='repeat(2, minmax(0, 1fr))'
      // The narrow panel fits the style and its width side by side, so the row never stacks.
      fixed
    >
      <Form.Field path={jsonPath} label={label} readonly={readonly}>
        <SelectControl
          items={LINE_STYLE_ITEMS}
          value={dash ?? DEFAULT_VALUE}
          readonly={readonly}
          onValueChange={(next) => {
            // A pick never blurs, so it commits itself.
            field.onValueChange(
              Stroke.ast,
              DASHES.find((candidate) => candidate === next),
            );
            field.onBlur();
          }}
        />
      </Form.Field>
      <LineWidthControl path={[...path.slice(0, -1), 'lineWidth']} readonly={readonly} />
    </Layout.Container>
  );
};

const drawn = (value: unknown) => value !== 'none';

/** A plain boolean style value as a switch beside its label, as the frame's other toggles are drawn. */
const BooleanSwitch = ({ path, label, readonly }: { path: readonly string[]; label: string; readonly?: boolean }) => {
  const field = useFormFieldState('BooleanSwitch', [...path]);
  const jsonPath = path.join('.');
  return (
    <Form.Field path={jsonPath} label={label} labelPlacement='beside' readonly={readonly}>
      <BooleanField
        {...field}
        type={Schema.Boolean.ast}
        label={label}
        jsonPath={jsonPath}
        readonly={readonly}
        indeterminate={field.getStatus().indeterminate}
      />
    </Form.Field>
  );
};

/**
 * A frame's four toggles, rendered at `overrides.fill` in two columns: Border (`overrides.stroke`, shared with the line
 * style) and Rounded (`overrides.corners`), then Fill and Guide (`overrides.guide`). The form shows each look value as
 * it is drawn, so its toggle is on unless the value is `none`.
 */
export const FrameTogglesField: FormFieldRenderer = ({ jsonPath, readonly }) => {
  const stylePath = (jsonPath ?? 'overrides.fill').split('.').slice(0, -1);
  const memory = useContext(DashMemoryContext);
  const defaults = useContext(FrameDefaultsContext);
  return (
    <Layout.Container
      layout='row'
      gutter='inherit'
      align='start'
      gap='md'
      columns='repeat(2, minmax(0, 1fr))'
      // Four short switches fit the narrow panel two to a row, so the grid never stacks.
      fixed
    >
      <StyleSwitch<Stroke>
        path={[...stylePath, 'stroke']}
        type={Stroke.ast}
        label='Border'
        readonly={readonly}
        isOn={drawn}
        valueFor={(on) => (on ? (memory.dash ?? defaults.stroke) : 'none')}
        onToggle={(previous, on) => !on && memory.remember(isStroke(previous) ? strokeDash(previous) : undefined)}
      />
      <StyleSwitch<Corners>
        path={[...stylePath, 'corners']}
        type={Corners.ast}
        label='Rounded'
        readonly={readonly}
        isOn={drawn}
        valueFor={(on) => (on ? 'all' : 'none')}
      />
      <StyleSwitch<Fill>
        path={[...stylePath, 'fill']}
        type={Fill.ast}
        label='Fill'
        readonly={readonly}
        isOn={drawn}
        valueFor={(on) => (on ? defaults.fill : 'none')}
      />
      <BooleanSwitch path={[...stylePath, 'guide']} label='Guide' readonly={readonly} />
    </Layout.Container>
  );
};
