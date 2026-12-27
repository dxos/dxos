//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Typography from '@dxos/react-ui/Typography';

import { RoutineNamespace } from '../../namespace.ts';
import { PIPELINE_STATE_HUE, type PipelineView } from '../PipelinePanel/index.ts';

export type PipelineSummaryProps = PipelineView & {
  /** Shows the pipeline's stages: the article switches to its Pipeline tab. */
  onDetails?: () => void;
};

/**
 * A pipeline's state and totals as one of the routine form's sections. The same four fields at any length of
 * pipeline, so it never grows with the stages; Details shows those, in the article's Pipeline tab.
 */
export const PipelineSummary = ({
  state,
  source,
  stages = [],
  error,
  runs,
  pending,
  total,
  outputs,
  onDetails,
}: PipelineSummaryProps) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);
  const sink = stages.at(-1)?.kind === 'sink' ? stages.at(-1)?.id : undefined;
  // A sink the script did not name reports under the default id, which says nothing.
  const flow = [source, sink !== 'sink' ? sink : undefined].filter(Boolean).join(' → ');

  return (
    <Layout.Flex
      column
      classNames='px-2 pb-2 dx-card-surface border border-separator rounded-xs'
      data-testid='routine.pipeline'
      data-state={state}
      data-source={source}
      data-runs={runs}
      data-pending={pending}
      data-total={total}
      data-outputs={outputs}
      data-stages={stages.map((stage) => `${stage.id} ${stage.in} ${stage.out}`).join(',')}
    >
      <Field.Header>
        <Typography.Text
          truncate
          tone='muted'
          classNames={error && 'text-error-text'}
          data-testid={error ? 'routine.pipeline.error' : undefined}
        >
          {error ?? flow}
        </Typography.Text>
        <Button.Root
          variant='ghost'
          icon='ph--sidebar-simple--regular'
          label={t('pipeline.details.label')}
          onClick={onDetails}
          disabled={!onDetails}
          data-testid='routine.pipeline.details'
        />
      </Field.Header>
      <Layout.Grid cols={4} gap='sm'>
        <SummaryField label={t('pipeline.state.label')}>
          <Tag.Tag hue={PIPELINE_STATE_HUE[state]} data-testid='routine.pipeline.state'>
            {t(`pipeline.state.${state}.label`)}
          </Tag.Tag>
        </SummaryField>
        <SummaryField label={t('pipeline.processed.label')}>
          {pending !== undefined && total !== undefined ? `${total - pending}/${total}` : '—'}
        </SummaryField>
        <SummaryField label={t('pipeline.runs.label')}>{String(runs)}</SummaryField>
        <SummaryField label={t('pipeline.outputs.label')}>{String(outputs ?? 0)}</SummaryField>
      </Layout.Grid>
    </Layout.Flex>
  );
};

PipelineSummary.displayName = 'PipelineSummary';

/** A read-only field as a static form row draws it: the label above the value. */
const SummaryField = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <Layout.Flex column classNames='min-w-0'>
    <Field.Root>
      <Field.Header>
        <Typography.Text truncate>{label}</Typography.Text>
      </Field.Header>
    </Field.Root>
    <div className='truncate'>{children}</div>
  </Layout.Flex>
);
