//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Hypercube, type HypercubeNode, createMemorySource, toHue } from '@dxos/react-ui-explorer';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import type * as Tag from '@dxos/react-ui/Tag';

import { RoutineNamespace } from '../../namespace.ts';
import type { PipelineState } from '../../util/index.ts';
import { type PipelineItem, PipelineItems } from '../PipelineItems/index.ts';

/** One stage of a run: the items that reached it and the items it passed on. */
export type PipelineStage = {
  readonly id: string;
  readonly kind: string;
  readonly in: number;
  readonly out: number;
  /** The artifacts the stage said it created. */
  readonly created?: number;
};

/** What a pipeline's views show: its state, its newest run's stages, and its progress through its source. */
export type PipelineView = {
  state: PipelineState;
  /** The stages of the newest run, source first. */
  stages?: readonly PipelineStage[];
  /** What the pipeline reads: the name of its feed, or of the object that holds it. */
  source?: string;
  /** The icon of the object the pipeline reads (a mailbox's), in place of the generic feed's. */
  sourceIcon?: string;
  /** The colour of that object's icon, so the card reads as the mailbox does elsewhere. */
  sourceHue?: string;
  /** Opens the object the pipeline reads; the source card carries a button for it. */
  onOpenSource?: () => void;
  /** Why the newest run failed, when it did. */
  error?: string;
  /** How many times the pipeline has run. */
  runs: number;
  /** Items in its source it has not processed yet; absent when the source keeps no position. */
  pending?: number;
  /** Items in its source, processed or not; absent when the source keeps no position. */
  total?: number;
  /** What its runs committed to their sinks, all runs together. */
  outputs?: number;
  /** The items its runs reported on, newest first; absent when its stages report no items. */
  items?: readonly PipelineItem[];
};

export type PipelinePanelProps = PipelineView;

/** The hue of a pipeline's state tag, shared by its views. */
export const PIPELINE_STATE_HUE: Record<PipelineState, Tag.TagHue> = {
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

const SOURCE = 'source';

/** The node id of a stage: its position, since two stages may share a name. */
const stageNode = (index: number) => `stage:${index}`;

/**
 * A pipeline's newest run as a chain of cards, source at the top and sink at the bottom, each card with its numbers in
 * two columns, inputs on the left and outputs on the right. The state is not shown: the Overview's Pipeline section has
 * it. Fills its container: the routine's Pipeline tab. Presentation only, so a story can show every state without a space.
 */
export const PipelinePanel = ({
  state,
  source: sourceName,
  sourceIcon,
  sourceHue,
  onOpenSource,
  stages = [],
  error,
  runs,
  pending,
  total,
  outputs,
  items,
}: PipelinePanelProps) => {
  const { t } = Hooks.useTranslation(RoutineNamespace.key);

  const source = useMemo(() => {
    const nodes: HypercubeNode[] = [
      {
        id: SOURCE,
        label: sourceName ?? t('pipeline.source.label'),
        typename: t('pipeline.source.label'),
        icon: sourceIcon ?? 'ph--rss--regular',
        hue: toHue(sourceHue) ?? 'sky',
        ...(onOpenSource ? { openLabel: t('pipeline.open-source.label') } : {}),
        // Inputs on the left, outputs on the right: the source takes in its feed and hands each run on.
        properties: [
          ...(pending !== undefined && total !== undefined
            ? [{ label: t('pipeline.processed.label'), value: `${total - pending}/${total}`, column: 'start' as const }]
            : []),
          { label: t('pipeline.runs.label'), value: String(runs), column: 'end' },
        ],
      },
      ...stages.map((stage, index): HypercubeNode => {
        const sink = stage.kind === 'sink';
        // Only a filter passes or drops each item; a batch folds many items into fewer outputs.
        const dropped = stage.kind === 'filter' && stage.out < stage.in;
        return {
          id: stageNode(index),
          // A sink the script did not name reports under the default id, which says nothing.
          label: sink && stage.id === 'sink' ? t('pipeline.sink.label') : stage.id,
          typename: sink ? t('pipeline.sink.label') : stage.kind,
          icon: KIND_ICON[stage.kind] ?? 'ph--circle--regular',
          hue: sink ? 'emerald' : dropped ? 'amber' : 'neutral',
          // What the stage took in on the left; what it passed on, dropped or created on the right.
          properties: [
            { label: t('pipeline.in.label'), value: String(stage.in), column: 'start' },
            { label: t('pipeline.out.label'), value: String(stage.out), column: 'end' },
            ...(dropped
              ? [{ label: t('pipeline.dropped.label'), value: String(stage.in - stage.out), column: 'end' as const }]
              : []),
            ...(stage.created !== undefined
              ? [{ label: t('pipeline.created.label'), value: String(stage.created), column: 'end' as const }]
              : []),
            ...(sink && outputs !== undefined
              ? [{ label: t('pipeline.outputs.label'), value: String(outputs), column: 'end' as const }]
              : []),
          ],
        };
      }),
    ];
    return createMemorySource({
      nodes,
      // A relation, not a field, so the link runs header to header and the cards hold only their numbers.
      relations: nodes.slice(0, -1).map((node, index) => ({
        typename: 'next',
        source: node.id,
        target: nodes[index + 1].id,
      })),
    });
  }, [sourceName, sourceIcon, sourceHue, onOpenSource !== undefined, stages, runs, pending, total, outputs, t]);

  return (
    <Layout.Flex
      column
      classNames='dx-fill p-trim-md gap-2 min-w-0 min-h-0'
      data-testid='routine.pipeline.panel'
      data-state={state}
      data-source={sourceName}
      data-runs={runs}
      data-pending={pending}
      data-total={total}
      data-created={stages.reduce((sum, stage) => sum + (stage.created ?? 0), 0)}
      data-outputs={outputs}
      data-stages={stages.map((stage) => `${stage.id} ${stage.in} ${stage.out}`).join(',')}
    >
      {error ? (
        <p className='text-sm text-fg-muted line-clamp-3' data-testid='routine.pipeline.panel.error'>
          {error}
        </p>
      ) : null}
      {stages.length === 0 && !error ? (
        <p className='text-sm text-fg-muted'>{t(`pipeline.empty.${state === 'draft' ? 'draft' : 'untested'}.label`)}</p>
      ) : null}
      {/* Remounted per chain: the viewer's connectors are measured for the cards it mounted with. */}
      <Hypercube.Root
        key={stages.map((stage) => stage.id).join('/')}
        source={source}
        defaultFocus={[SOURCE]}
        mode='expand'
        expanded
        flow='down'
        cardMode='full'
        sideCardMode='full'
        fieldMode='all'
        onOpen={(nodeId) => nodeId === SOURCE && onOpenSource?.()}
      >
        <Hypercube.Viewport classNames='dx-grow' data-testid='routine.pipeline.stages' />
      </Hypercube.Root>
      {/* Beside the chain, how each item went through it: the chain says how many, the cards say which. */}
      {items && items.length > 0 ? <PipelineItems items={items} /> : null}
    </Layout.Flex>
  );
};

PipelinePanel.displayName = 'PipelinePanel';
