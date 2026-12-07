//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { StatusList, type StatusListStatus } from '@dxos/react-ui-list';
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

/** One run of the pipeline, a test or a fire on new data. */
export type PipelineRun = {
  readonly id: string;
  readonly startedAt: number;
  readonly duration: number;
  readonly status: 'success' | 'failure' | 'incomplete' | 'pending';
  readonly output?: string;
  readonly error?: string;
  readonly stages?: readonly PipelineStage[];
};

export type PipelinePanelProps = {
  state: PipelineState;
  /** Whether new items run it; separate from `state`, since a deployed pipeline can be failing. */
  deployed: boolean;
  /** What the user asked the pipeline to do. */
  description?: string;
  /** Name of what the pipeline reads (a mailbox, a channel). */
  source?: string;
  /** Name of the script that backs it. */
  script?: string;
  /** Newest first. */
  runs: readonly PipelineRun[];
  /** Runs listed before the rest are cut. */
  maxRuns?: number;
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
  window: 'ph--frame-corners--regular',
};

const RUN_STATUS: Record<PipelineRun['status'], StatusListStatus> = {
  success: 'success',
  failure: 'failed',
  incomplete: 'working',
  pending: 'working',
};

const DEFAULT_MAX_RUNS = 8;

/**
 * A pipeline's state, read top to bottom: how far it has come (built, tested, deployed), what each stage of its
 * newest run did, what that run printed, and the runs before it. Presentation only, so a story can show every
 * state without a space.
 */
export const PipelinePanel = ({
  state,
  deployed,
  description,
  source,
  script,
  runs,
  maxRuns = DEFAULT_MAX_RUNS,
}: PipelinePanelProps) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);
  const [latest] = runs;
  const built = state !== 'draft';
  const tested: StatusListStatus = latest === undefined || !built ? 'not-started' : RUN_STATUS[latest.status];

  return (
    <Layout.Flex column gap='md' classNames='p-trim-md' data-testid='routine.pipeline' data-state={state}>
      <StatusList.Root aria-label={t('pipeline.title')}>
        <Card.Header>
          <Card.Title>{t('pipeline.title')}</Card.Title>
          <Tag.Tag hue={STATE_HUE[state]} data-testid='routine.pipeline.state'>
            {t(`pipeline.state.${state}.label`)}
          </Tag.Tag>
        </Card.Header>
        {description ? (
          <Card.Row span='full'>
            <Card.Text variant='muted' lines={3}>
              {description}
            </Card.Text>
          </Card.Row>
        ) : null}
        <StatusList.Item status={built ? 'success' : 'not-started'} data-step='build'>
          {built
            ? t('pipeline.step.build.done.label', { script: script ?? t('pipeline.script.label') })
            : t('pipeline.step.build.todo.label')}
        </StatusList.Item>
        <StatusList.Item status={tested} data-step='test'>
          {tested === 'not-started'
            ? t('pipeline.step.test.todo.label')
            : tested === 'failed'
              ? t('pipeline.step.test.failed.label', { error: latest?.error ?? '' })
              : tested === 'working'
                ? t('pipeline.step.test.working.label')
                : t('pipeline.step.test.done.label', { summary: summarize(latest) })}
        </StatusList.Item>
        <StatusList.Item status={deployed ? 'success' : 'not-started'} data-step='deploy'>
          {deployed
            ? t('pipeline.step.deploy.done.label', { source: source ?? t('pipeline.source.label') })
            : t('pipeline.step.deploy.todo.label')}
        </StatusList.Item>
      </StatusList.Root>

      {latest?.stages && latest.stages.length > 0 ? (
        <Card.Root grid role='list' aria-label={t('pipeline.stages.title')} data-testid='routine.pipeline.stages'>
          <Card.Header>
            <Card.Title>{t('pipeline.stages.title')}</Card.Title>
          </Card.Header>
          {latest.stages.map((stage, index) => (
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
        </Card.Root>
      ) : null}

      {latest?.output ? (
        <Card.Root data-testid='routine.pipeline.result'>
          <Card.Header>
            <Card.Title>{t('pipeline.result.title')}</Card.Title>
          </Card.Header>
          <Card.Body>
            <pre className='max-bs-48 overflow-auto whitespace-pre-wrap text-xs font-mono'>{latest.output}</pre>
          </Card.Body>
        </Card.Root>
      ) : null}

      {runs.length > 0 ? (
        <StatusList.Root aria-label={t('routine-runs.label')} data-testid='routine.pipeline.runs'>
          <Card.Header>
            <Card.Title>{`${t('routine-runs.label')} (${runs.length})`}</Card.Title>
          </Card.Header>
          {runs.slice(0, maxRuns).map((run) => (
            <StatusList.Item
              key={run.id}
              status={RUN_STATUS[run.status]}
              statusLabel={t(`history.status.${run.status}.label`)}
              data-testid='routine.pipeline.run'
            >
              {`${formatTime(run.startedAt)} · ${run.error ?? summarize(run)}`}
            </StatusList.Item>
          ))}
        </StatusList.Root>
      ) : null}
    </Layout.Flex>
  );
};

PipelinePanel.displayName = 'PipelinePanel';

/** A run in a few words: what entered its first stage and left its last, else the last line it printed. */
const summarize = (run: PipelineRun | undefined): string => {
  if (!run) {
    return '';
  }
  const first = run.stages?.at(0);
  const last = run.stages?.at(-1);
  if (first && last) {
    return `${first.in} in → ${last.out} out`;
  }
  return run.output?.trim().split('\n').at(-1) ?? '';
};

const formatTime = (timestamp: number): string =>
  new Date(timestamp).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
