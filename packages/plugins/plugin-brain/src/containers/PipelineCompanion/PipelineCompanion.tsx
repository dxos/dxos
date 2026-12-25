//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import { type Fact, type Pipeline } from '@dxos/echo-memory';
import { Profile } from '@dxos/pipeline-conversation';
import { Scene2DView } from '@dxos/react-ui-canvas';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { BrainCapabilities } from '#types';

import { type FactStoreRegistry } from '../../capabilities/fact-store-registry.ts';
import * as ConversationRoutine from '../../ConversationRoutine.ts';
import { BrainNamespace } from '../../namespace.ts';
import { useConversationFacts } from '../FactsCompanion/use-conversation.ts';
import { TOP_SOURCES, count, elapsed, modelName, moment, totals, usd } from './pipeline-diagram.ts';
import { type NamedEntity, namedEntities, pipelineDocument, readPipelines, selectPipeline } from './pipeline.ts';

export type PipelineCompanionProps = {
  /** The object the panel is shown beside; none for the active space's memory. */
  companionTo?: Obj.Unknown;
};

/**
 * The pipeline that filled the space's memory, as its memory records it. One tab draws its sources, stages, models and
 * output on a read-only canvas; the other lists its counters, cost and time, and its busiest channels with their first and
 * last message and the cursor reading stopped at. Beside a chat, what reading that chat did and the names found in it.
 */
export const PipelineCompanion = ({ companionTo }: PipelineCompanionProps) => {
  const registry = Hooks.useCapability(BrainCapabilities.FactStoreRegistry);
  const space = ToolkitHooks.useActiveSpace();
  if (ConversationRoutine.isSubject(companionTo)) {
    return <ConversationPipeline key={Obj.getURI(companionTo)} registry={registry} subject={companionTo} />;
  }
  return space ? <PipelinePanel registry={registry} spaceId={space.id} /> : null;
};

PipelineCompanion.displayName = 'PipelineCompanion';

type ConversationPipelineProps = { registry: FactStoreRegistry; subject: ConversationRoutine.Subject };

const ConversationPipeline = ({ registry, subject }: ConversationPipelineProps) => {
  const spaceId = Obj.getDatabase(subject)?.spaceId;
  const conversation = useMemo(() => ({ owner: subject, uri: Profile.uriOf(subject) }), [subject]);
  const { facts } = useConversationFacts(conversation);
  return spaceId ? (
    <PipelinePanel registry={registry} spaceId={spaceId} conversation={conversation.uri} facts={facts} />
  ) : null;
};

type PipelinePanelProps = {
  registry: FactStoreRegistry;
  spaceId: string;
  /** Shows this conversation's state only. */
  conversation?: string;
  /** The conversation's facts, whose names are listed. */
  facts?: readonly Fact.Fact[];
};

const PipelinePanel = ({ registry, spaceId, conversation, facts }: PipelinePanelProps) => {
  const { t } = UiHooks.useTranslation(BrainNamespace.key);
  const [pipelines, setPipelines] = useState<readonly Pipeline.State[]>([]);
  useEffect(() => {
    let cancelled = false;
    const refresh = () =>
      void readPipelines(registry.forSpace(spaceId)).then((states) => !cancelled && setPipelines(states));
    refresh();
    const unsubscribe = registry.subscribe(spaceId, refresh);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [registry, spaceId]);

  const state = selectPipeline(pipelines, conversation);
  // The run is recorded only where the host serves the store, so names can be known without one.
  const entities = useMemo(() => namedEntities(facts ?? []), [facts]);
  const none = conversation ? t('pipeline-unrecorded.message') : t('pipeline-none.message');
  const [chosen, setChosen] = useState<PipelineTab>();
  // Names without a recorded run have no diagram to open on.
  const tab = chosen ?? (state || entities.length === 0 ? 'pipeline' : 'stats');

  return (
    <Tabs.Root asChild orientation='horizontal' value={tab} onValueChange={(value) => isTab(value) && setChosen(value)}>
      <Panel.Root data-testid='brain.pipeline'>
        <Panel.Header>
          <Toolbar.Root>
            <Tabs.List>
              <Tabs.Trigger value='pipeline' data-testid='brain.pipeline.tab.pipeline'>
                {t('pipeline-diagram.label')}
              </Tabs.Trigger>
              <Tabs.Trigger value='stats' data-testid='brain.pipeline.tab.stats'>
                {t('pipeline-stats.label')}
              </Tabs.Trigger>
            </Tabs.List>
          </Toolbar.Root>
        </Panel.Header>
        <PipelineTabPanel tab={tab}>
          {tab === 'pipeline' ? (
            state && <PipelineDiagram state={state} />
          ) : (
            <ScrollArea.Root>
              <ScrollArea.Viewport>
                <PipelineStats state={state} entities={entities} />
              </ScrollArea.Viewport>
            </ScrollArea.Root>
          )}
        </PipelineTabPanel>
        <Panel.Footer classNames='px-3 py-1 border-t border-separator'>
          <span role='status' className='text-xs text-fg-muted' data-testid='brain.pipeline.status'>
            {state ? statusOf(state) : none}
          </span>
        </Panel.Footer>
      </Panel.Root>
    </Tabs.Root>
  );
};

/** The chosen tab's panel. Not `Tabs.Content`, which mounts hidden for a frame, where the canvas would measure zero. */
const PipelineTabPanel = ({ tab, children }: PropsWithChildren<{ tab: PipelineTab }>) => {
  const { hidden: _hidden, ...props } = Tabs.useContext().getContentProps({ value: tab });
  return (
    <Panel.Body {...props} classNames='min-h-0 dx-focus-ring'>
      {children}
    </Panel.Body>
  );
};

const TABS = ['pipeline', 'stats'] as const;
type PipelineTab = (typeof TABS)[number];
const isTab = (value: string): value is PipelineTab => TABS.some((tab) => tab === value);

/** What ran, how it ended, how long it worked and what it cost. */
const statusOf = (state: Pipeline.State): string => {
  const { costUsd } = totals(state);
  return [state.name, state.status, elapsed(state), costUsd !== undefined && usd(costUsd)].filter(Boolean).join(' · ');
};

/** The highest zoom the diagram is enlarged to in a wide panel. */
const FIT_ZOOM = 2;

const PipelineDiagram = ({ state }: { state: Pipeline.State }) => {
  const { t } = UiHooks.useTranslation(BrainNamespace.key);
  const document = useMemo(() => pipelineDocument(state), [state]);
  return (
    <div
      role='img'
      aria-label={t('pipeline-companion.label')}
      className='dx-fill overflow-hidden p-2'
      data-testid='brain.pipeline.diagram'
    >
      <Scene2DView document={document} theme='flat' camera='fit' fitZoom={FIT_ZOOM} margin={0.04} grid={false} locked />
    </div>
  );
};

type PipelineStatsProps = { state?: Pipeline.State; entities: readonly NamedEntity[] };

const PipelineStats = ({ state, entities }: PipelineStatsProps) => {
  const { t } = UiHooks.useTranslation(BrainNamespace.key);
  const sections: Section[] = [];
  if (state) {
    const sum = totals(state);
    const stages = [...state.stages].sort((left, right) => left.order - right.order);
    sections.push(
      {
        head: [t('pipeline-run.label')],
        rows: [
          [t('pipeline-time.label'), `${moment(state.startedAt)} → ${moment(state.endedAt)} UTC`],
          [t('pipeline-duration.label'), elapsed(state) ?? '–'],
          [
            t('pipeline-messages.label'),
            state.id ? count(sum.items) : `${count(sum.items)} · ${count(sum.sources)} channels`,
          ],
          [t('pipeline-first.label'), moment(sum.first)],
          [t('pipeline-last.label'), moment(sum.last)],
          [t('pipeline-facts.label'), state.facts !== undefined ? count(state.facts) : '–'],
          [t('pipeline-calls.label'), `${count(sum.calls)} · ${count(sum.tokens)} tokens`],
          [t('pipeline-cost.label'), sum.costUsd !== undefined ? usd(sum.costUsd) : '–'],
        ],
      },
      {
        head: [
          t('pipeline-stage.label'),
          t('pipeline-model.label'),
          t('pipeline-calls.label'),
          t('pipeline-cost.label'),
        ],
        rows: stages.flatMap((stage) =>
          stage.models.length === 0
            ? [[stage.label, '–', '–', '–']]
            : stage.models.map((usage) => [
                stage.label,
                modelName(usage.model),
                count(usage.calls),
                usage.costUsd !== undefined ? usd(usage.costUsd) : '–',
              ]),
        ),
      },
    );
  }
  if (entities.length > 0) {
    sections.push({
      testId: 'brain.pipeline.entities',
      head: [
        t('pipeline-entity.label'),
        t('pipeline-entity-kind.label'),
        t('pipeline-entity-contact.label'),
        t('pipeline-facts.label'),
      ],
      rows: entities.map(({ label, kind, linked, facts }) => [
        label,
        t(`pipeline-entity-${kind}.label`),
        linked ? t('pipeline-entity-linked.label') : '–',
        count(facts),
      ]),
    });
  }
  if (state && !state.id) {
    const busiest = [...state.sources].sort((left, right) => right.items - left.items).slice(0, TOP_SOURCES);
    sections.push({
      head: [
        t('pipeline-channel.label'),
        t('pipeline-messages.label'),
        t('pipeline-first.label'),
        t('pipeline-last.label'),
        t('pipeline-cursor.label'),
      ],
      rows: busiest.map((source) => [
        source.label ?? source.id,
        count(source.items),
        moment(source.firstItemAt),
        moment(source.lastItemAt),
        source.cursor ?? '–',
      ]),
    });
  }

  return sections.length > 0 ? (
    <div className='p-2' data-testid='brain.pipeline.stats'>
      <Sections sections={sections} />
    </div>
  ) : null;
};

type Section = { head: readonly string[]; rows: readonly (readonly string[])[]; testId?: string };

/** Sections of one table, so their columns line up; the last cell of a shorter row spans the columns left over. */
const Sections = ({ sections }: { sections: readonly Section[] }) => {
  const columns = Math.max(...sections.flatMap(({ head, rows }) => [head, ...rows].map((row) => row.length)));
  const spanOf = (row: readonly string[], index: number) => (index === row.length - 1 ? columns - index : 1);
  return (
    <table className='text-sm border-collapse w-full'>
      {sections.map(({ head, rows, testId }, section) => (
        <tbody key={section} data-testid={testId}>
          <tr>
            {head.map((cell, index) => (
              <th
                key={index}
                scope='col'
                colSpan={spanOf(head, index)}
                className={`text-start font-medium px-2 pb-1 border-b border-separator ${section > 0 ? 'pt-4' : 'pt-1'}`}
              >
                {cell}
              </th>
            ))}
          </tr>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, column) => (
                <td
                  key={column}
                  colSpan={spanOf(row, column)}
                  className='px-2 py-1 align-top border-b border-separator max-w-[16rem] truncate'
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
};
