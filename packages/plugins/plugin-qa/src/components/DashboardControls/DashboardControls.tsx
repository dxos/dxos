//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode, useMemo } from 'react';

import { type Matrix, TestKind } from '@dxos/qa';
import * as Select from '@dxos/react-ui/Select';
import { useTranslation } from '@dxos/react-ui/Theme';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { AXES, type Axis, type DashboardView, FIXED_MEASURES, type Measure, measuresOf } from '#model';

import { QaNamespace } from '../../namespace.ts';
import { KIND_ICON } from '../NodeLabel/index.ts';

const AXIS_ICON: Record<Axis, string> = {
  runs: 'ph--clock-counter-clockwise--regular',
  metrics: 'ph--gauge--regular',
};

const measureIcon = (measure: Measure): string => {
  switch (measure) {
    case 'status':
      return 'ph--check-circle--regular';
    case 'score':
      return 'ph--percent--regular';
    case 'durationMs':
      return 'ph--timer--regular';
    default:
      return 'ph--chart-line--regular';
  }
};

const ANY = 'any';
const TROUBLED = 'troubled';

type ChoiceProps<T extends string> = {
  label: string;
  value: T;
  options: { value: T; label: string; icon: string }[];
  onChange: (value: T) => void;
};

const Choice = <T extends string>({ label, value, options, onChange }: ChoiceProps<T>) => (
  <Select.Root
    items={options}
    value={[value]}
    onValueChange={({ value: [next] }) => {
      const option = options.find((candidate) => candidate.value === next);
      if (option) {
        onChange(option.value);
      }
    }}
  >
    <Select.Trigger aria-label={label} fixed />
    <Select.Content>
      {options.map((item) => (
        <Select.Item key={item.value} item={item} />
      ))}
    </Select.Content>
  </Select.Root>
);

export type DashboardControlsProps = {
  matrix: Matrix;
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  /** Placed at the end of the bar. */
  end?: ReactNode;
};

/** The selectors of what results show: columns, measure, kind, and only what failed. */
export const DashboardControls = ({ matrix, view, onViewChange, end }: DashboardControlsProps) => {
  const { t } = useTranslation(QaNamespace.key);
  const measures = useMemo(
    () =>
      measuresOf(matrix).map((value) => ({
        value,
        label: FIXED_MEASURES.some((fixed) => fixed === value) ? t(`measure.${value}.label`) : value,
        icon: measureIcon(value),
      })),
    [matrix, t],
  );
  const kinds = useMemo(
    () => [
      { value: ANY, label: t('kind.any.label'), icon: 'ph--squares-four--regular' },
      ...TestKind.literals
        .filter((value) => value !== 'demo' || matrix.rows.some(({ kind }) => kind === value))
        .map((value) => ({ value, label: t(`kind.${value}.label`), icon: KIND_ICON[value] })),
    ],
    [matrix, t],
  );
  return (
    <Toolbar.Root>
      <Toolbar.ToggleGroup
        type='single'
        aria-label={t('axis.label')}
        value={view.axis}
        onValueChange={(value) => onViewChange({ ...view, axis: AXES.find((axis) => axis === value) ?? view.axis })}
      >
        {AXES.map((axis) => (
          <ToggleGroup.Item key={axis} value={axis} icon={AXIS_ICON[axis]} label={t(`axis.${axis}.label`)} />
        ))}
      </Toolbar.ToggleGroup>
      {view.axis === 'runs' && (
        <Choice
          label={t('measure.label')}
          value={view.measure}
          options={measures}
          onChange={(measure) => onViewChange({ ...view, measure })}
        />
      )}
      <Choice
        label={t('kind.label')}
        value={view.kind ?? ANY}
        options={kinds}
        onChange={(value) => onViewChange({ ...view, kind: TestKind.literals.find((kind) => kind === value) })}
      />
      <Toolbar.ToggleGroup
        type='multiple'
        value={view.onlyTroubled ? [TROUBLED] : []}
        onValueChange={(pressed) => onViewChange({ ...view, onlyTroubled: pressed.includes(TROUBLED) })}
      >
        <ToggleGroup.Item value={TROUBLED} label={t('only-troubled.label')} />
      </Toolbar.ToggleGroup>
      {end && <span className='grow' />}
      {end}
    </Toolbar.Root>
  );
};

DashboardControls.displayName = 'DashboardControls';
