//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useDeferredValue, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Filter, Obj } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { useQuery } from '@dxos/echo-react';
import { type SpaceId } from '@dxos/keys';
import { Profile, entityFinder } from '@dxos/pipeline-conversation';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { FactViewer, type FactViewerRootProps } from '@dxos/react-ui-rdf';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Organization, Outline, Person } from '@dxos/types';

import { BrainCapabilities } from '#types';

import { TabPanel } from '../../components/index.ts';
import { useFacts } from '../../hooks/use-facts.ts';
import { type NamedEntity, isAbout, listedFacts, namedEntities } from '../../names.ts';
import { BrainNamespace } from '../../namespace.ts';
import { PipelinePanel } from '../PipelineCompanion/PipelinePanel.tsx';
import { NamesList } from './NamesList.tsx';

const TABS = ['insights', 'pipeline'] as const;
type InsightsTab = (typeof TABS)[number];
const isTab = (value: string): value is InsightsTab => TABS.some((tab) => tab === value);

const SCOPES = ['own', 'space'] as const;
type Scope = (typeof SCOPES)[number];
const isScope = (value: string): value is Scope => SCOPES.some((scope) => scope === value);

/** What the companion is shown beside, when that is read for facts itself. */
export type InsightsSubject = {
  /** The conversation its facts are filed under. */
  readonly uri: string;
  /** What its runs are recorded for, when that is not the conversation: an email's mailbox. */
  readonly run?: string;
  /** What the switch between it and its space calls it. */
  readonly label: string;
  readonly text: string;
  /** Undefined until they are read. */
  readonly facts?: readonly Fact.Fact[];
  /** Whether what the space knows is shown while nothing was read from it. */
  readonly spaceFirst?: boolean;
};

export type InsightsPanelProps = PropsWithChildren<
  { spaceId: SpaceId; subject?: InsightsSubject } & Pick<FactViewerRootProps, 'sourceLabel' | 'onSelect'>
>;

/** The frame of the companion; `children` is its footer. */
export const InsightsPanel = ({ spaceId, subject, sourceLabel, onSelect, children }: InsightsPanelProps) => {
  const { t } = UiHooks.useTranslation(BrainNamespace.key);
  const registry = Hooks.useCapability(BrainCapabilities.FactStoreRegistry);
  const [tab, setTab] = useState<InsightsTab>('insights');
  const [chosen, setChosen] = useState<Scope>();
  const names = useNames(spaceId, subject);
  const own = useMemo(() => listedFacts(subject?.facts ?? []), [subject?.facts]);
  const waiting = subject !== undefined && subject.facts === undefined;
  const scope: Scope = !subject
    ? 'space'
    : (chosen ?? (subject.spaceFirst && !waiting && own.length === 0 ? 'space' : 'own'));

  return (
    <Tabs.Root asChild orientation='horizontal' value={tab} onValueChange={(value) => isTab(value) && setTab(value)}>
      <Panel.Root data-testid='brain.insights'>
        <Panel.Header>
          <Toolbar.Root>
            <Tabs.List>
              <Tabs.Trigger value='insights' data-testid='brain.insights.tab.insights'>
                {t('insights-companion.label')}
              </Tabs.Trigger>
              <Tabs.Trigger value='pipeline' data-testid='brain.insights.tab.pipeline'>
                {t('pipeline-companion.label')}
              </Tabs.Trigger>
            </Tabs.List>
            {subject && tab === 'insights' && (
              <>
                <Toolbar.Separator variant='gap' />
                <ToggleGroup.Root
                  type='single'
                  value={scope}
                  onValueChange={(value) => isScope(value) && setChosen(value)}
                  aria-label={t('insights-scope.label')}
                >
                  <ToggleGroup.Item value='own' label={subject.label} data-testid='brain.insights.scope.own' />
                  <ToggleGroup.Item
                    value='space'
                    label={t('insights-scope-space.label')}
                    data-testid='brain.insights.scope.space'
                  />
                </ToggleGroup.Root>
              </>
            )}
          </Toolbar.Root>
        </Panel.Header>
        <TabPanel tab={tab} data-testid={`brain.insights.${scope}`}>
          {tab === 'pipeline' ? (
            <PipelinePanel
              registry={registry}
              spaceId={spaceId}
              conversation={subject?.run ?? subject?.uri}
              names={names}
            />
          ) : scope === 'space' ? (
            <SpaceFacts spaceId={spaceId} names={subject && names}>
              {children}
            </SpaceFacts>
          ) : (
            <FactList facts={own} names={names} groupBy='source' sourceLabel={sourceLabel} onSelect={onSelect}>
              {children}
            </FactList>
          )}
        </TabPanel>
      </Panel.Root>
    </Tabs.Root>
  );
};

/** The names in the subject's text and facts. */
const useNames = (spaceId: SpaceId, subject: InsightsSubject | undefined): readonly NamedEntity[] => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const db = client.spaces.get(spaceId)?.db;
  const people = useQuery(db, Filter.type(Person.Person));
  const organizations = useQuery(db, Filter.type(Organization.Organization));
  const find = useMemo(() => entityFinder(people, organizations), [people, organizations]);
  // Behind the writer: every contact is looked for in the whole text.
  const text = useDeferredValue(subject?.text ?? '');
  const contacts = useMemo(() => find(text), [find, text]);
  return useMemo(() => namedEntities(subject?.facts ?? [], contacts), [subject?.facts, contacts]);
};

type FactListProps = PropsWithChildren<
  { facts: Fact.Fact[]; names: readonly NamedEntity[] } & Pick<
    FactViewerRootProps,
    'groupBy' | 'sourceLabel' | 'onSelect'
  >
>;

/** Names, then the facts about the one picked, or all of them. */
const FactList = ({ facts, names, children, ...props }: FactListProps) => {
  const [selected, setSelected] = useState<string>();
  const name = names.find(({ id }) => id === selected);
  const shown = useMemo(() => (name ? facts.filter((fact) => isAbout(fact, name)) : facts), [facts, name]);
  return (
    <FactViewer.Root {...props} facts={shown}>
      <FactViewer.Toolbar views={false} />
      <FactViewer.List>
        {names.length > 0 && <NamesList names={names} selected={name?.id} onSelect={setSelected} />}
      </FactViewer.List>
      {children}
    </FactViewer.Root>
  );
};

/** What the whole space knows; beside an article, with the names in that article to pick from. */
const SpaceFacts = ({
  spaceId,
  names,
  children,
}: PropsWithChildren<{ spaceId: SpaceId; names?: readonly NamedEntity[] }>) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const stored = useFacts(client, spaceId);
  const facts = useMemo(() => listedFacts(stored ?? []), [stored]);
  const db = client.spaces.get(spaceId)?.db;
  const documents = useQuery(db, Filter.type(Markdown.Document));
  const outlines = useQuery(db, Filter.type(Outline.Outline));
  const sourceLabel = useMemo(() => {
    const labels = new Map(
      [...documents, ...outlines].map((article) => [Profile.uriOf(article), Obj.getLabel(article)]),
    );
    return (source: string) => labels.get(source.split('#')[0]);
  }, [documents, outlines]);
  const all = useMemo(() => names ?? namedEntities(stored ?? []), [names, stored]);
  return (
    <FactList facts={facts} names={all} sourceLabel={sourceLabel}>
      {children}
    </FactList>
  );
};
