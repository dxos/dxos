//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';

import { RoutineNamespace } from '../../namespace.ts';
import type { PipelineState } from '../../util/index.ts';

/** One stage of a run: the items that reached it and the items it passed on. */
export type PipelineStage = {
  readonly id: string;
  readonly kind: string;
  readonly in: number;
  readonly out: number;
};

export type PipelinePanelProps = {
  state: PipelineState;
  /** The stages of the newest run, source first. */
  stages?: readonly PipelineStage[];
  /** Why the newest run failed, when it did. */
  error?: string;
  /** How many times the pipeline has run. */
  runs: number;
  /** Items in its source it has not processed yet; absent when the source keeps no position. */
  pending?: number;
  /** What its runs committed to their sinks, all runs together. */
  outputs?: number;
};

const STATE_HUE: Record<PipelineState, Tag.TagHue> = {
  draft: 'neutral',
  untested: 'neutral',
  failing: 'red',
  tested: 'sky',
  live: 'green',
};

const KIND_ICON: Record<string, string> = {
  filter: 'ph--funnel--regular',
  map: 'ph--arrows-left-right--regular',
  batch: 'ph--stack--regular',
  sink: 'ph--tray-arrow-down--regular',
  window: 'ph--frame-corners--regular',
};

/**
 * A pipeline's state and what each stage of its newest run did. Presentation only, so a story can show every
 * state without a space.
 */
export const PipelinePanel = ({ state, stages = [], error, runs, pending, outputs }: PipelinePanelProps) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);

  return (
    <Layout.Flex
      column
      classNames='p-trim-md'
      data-testid='routine.pipeline'
      data-state={state}
      data-runs={runs}
      data-pending={pending}
      data-outputs={outputs}
    >
      <Card.Root grid role='list' aria-label={t('pipeline.title')} data-testid='routine.pipeline.stages'>
        <Card.Header>
          <Card.Title>{t('pipeline.title')}</Card.Title>
          <Tag.Tag hue={STATE_HUE[state]} data-testid='routine.pipeline.state'>
            {t(`pipeline.state.${state}.label`)}
          </Tag.Tag>
        </Card.Header>
        {pending !== undefined || outputs !== undefined ? (
          <Card.Row span='full'>
            <Card.Text variant='muted' data-testid='routine.pipeline.totals'>
              {[
                pending !== undefined ? t('pipeline.pending.label', { count: pending }) : undefined,
                outputs !== undefined ? t('pipeline.outputs.label', { count: outputs }) : undefined,
              ]
                .filter((part) => part !== undefined)
                .join(' · ')}
            </Card.Text>
          </Card.Row>
        ) : null}
        {error ? (
          <Card.Row span='full' data-testid='routine.pipeline.error'>
            <Card.Text variant='muted' lines={3}>
              {error}
            </Card.Text>
          </Card.Row>
        ) : null}
        {stages.map((stage, index) => (
          <Card.Row
            key={`${index}:${stage.id}`}
            role='listitem'
            icon={KIND_ICON[stage.kind] ?? 'ph--circle--regular'}
            trailing={
              <span className='tabular-nums text-fg-muted' data-testid='routine.pipeline.stage.counts'>
                {stage.in} → {stage.out}
              </span>
            }
            data-stage={stage.id}
            data-testid='routine.pipeline.stage'
          >
            <Card.Text truncate>{stage.id}</Card.Text>
          </Card.Row>
        ))}
        {stages.length === 0 && !error ? (
          <Card.Row span='full'>
            <Card.Text variant='muted'>
              {t(`pipeline.empty.${state === 'draft' ? 'draft' : 'untested'}.label`)}
            </Card.Text>
          </Card.Row>
        ) : null}
      </Card.Root>
    </Layout.Flex>
  );
};

PipelinePanel.displayName = 'PipelinePanel';
