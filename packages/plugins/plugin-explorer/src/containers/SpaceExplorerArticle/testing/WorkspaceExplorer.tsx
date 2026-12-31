//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as Select from '@dxos/react-ui/Select';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Tag from '@dxos/react-ui/Tag';
import { Loading } from '@dxos/react-ui/testing';

import { type AccessModel } from './access.ts';
import { AccessTab } from './AccessTab.tsx';
import { setViewer } from './handlers.ts';
import { type Explain } from './ItemView.tsx';
import { OntologyTab } from './OntologyTab.tsx';
import { ActorPill, ActorRow, KIND_LABELS } from './parts.tsx';
import { EVERYTHING, useReaderSpace } from './useReaderSpace.ts';
import { type Goto, readersOf, viewOf } from './view.ts';
import { WorkspaceProvider } from './WorkspaceContext.ts';

export type WorkspaceTab = 'ontology' | 'access';

const TABS: readonly { value: WorkspaceTab; label: string; subtext: string; icon: string }[] = [
  { value: 'ontology', label: 'Ontology', subtext: 'ECHO', icon: 'ph--graph--regular' },
  { value: 'access', label: 'Access', subtext: 'HALO', icon: 'ph--shield-check--regular' },
];

const isTab = (value: string): value is WorkspaceTab => TABS.some((tab) => tab.value === value);

export type WorkspaceExplorerProps = {
  /** The workspace and who may do what in it. */
  model: AccessModel;
  /** The id of the actor whose view opens; everything where unset. */
  actor?: string;
  /** The tab that opens. */
  tab?: WorkspaceTab;
  /** The name of the mount that is chosen in the rail. */
  mount?: string;
};

/**
 * A workspace from its systems: the graph as one actor has it on one tab, and who may do what on the other. The
 * actor is chosen once, in the head or in the list of actors, and both tabs follow.
 */
export const WorkspaceExplorer = ({
  model,
  actor: initialActor,
  tab: initialTab = 'ontology',
  mount: initialMount,
}: WorkspaceExplorerProps) => {
  const [actorId, setActorId] = useState(initialActor);
  useEffect(() => setActorId(initialActor), [initialActor]);
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);
  const [mount, setMount] = useState(initialMount);
  const [goto, setGoto] = useState<Goto>();
  const [explain, setExplain] = useState<Explain>();
  const [credential, setCredential] = useState<string>();

  const { workspace } = model;
  const { findActor } = workspace;
  const actor = findActor(actorId);
  useEffect(() => {
    setViewer(actor && { model, actor });
    return () => setViewer(undefined);
  }, [model, actor]);
  const view = useMemo(() => viewOf(model, actor), [model, actor]);
  const readers = useMemo(() => readersOf(model), [model]);
  const reader = useReaderSpace(actor?.id ?? EVERYTHING, view);

  const items = useMemo(
    () => [
      { value: EVERYTHING, label: 'Everything, nothing withheld' },
      ...workspace.actors.map(({ id, name, kind, title }) => ({
        value: id,
        label: `${name} · ${KIND_LABELS[kind]} · ${title}`,
      })),
    ],
    [workspace],
  );

  const handleExplain = useCallback((asked: Explain, as?: string) => {
    if (as !== undefined) {
      setActorId(as);
    }
    setExplain(asked);
    setTab('access');
  }, []);
  const handleCredential = useCallback((id: string) => {
    setCredential(id);
    setTab('access');
  }, []);
  const handleGoto = useCallback((to: Goto) => {
    setGoto(to);
    setTab('ontology');
  }, []);
  const handleGone = useCallback(() => setGoto(undefined), []);
  const handleActor = useCallback((id: string | undefined) => {
    setActorId(id);
    setExplain(undefined);
  }, []);

  return (
    <WorkspaceProvider value={workspace}>
      <Tabs.Root
        orientation='horizontal'
        value={tab}
        onValueChange={(value) => isTab(value) && setTab(value)}
        classNames='dx-fill flex flex-col'
      >
        <Flex
          gap='md'
          align='center'
          classNames='shrink-0 border-b border-separator bg-toolbar-surface px-3 py-1.5'
          data-testid='company.head'
        >
          <Flex gap='sm' align='center' classNames='shrink-0'>
            <Icon.Icon icon={workspace.icon} size='md' />
            <h1 className='text-base font-semibold'>{workspace.name}</h1>
          </Flex>
          <div role='separator' aria-orientation='vertical' className='h-5 shrink-0 border-s border-separator' />
          <Tabs.List classNames='shrink-0'>
            {TABS.map(({ value, label, subtext, icon }) => (
              <Tabs.Trigger key={value} value={value} data-testid={`company.tab.${value}`}>
                <Icon.Icon icon={icon} />
                <span className='flex items-baseline gap-1.5'>
                  <span>{label}</span>
                  <span className='text-xs font-normal text-fg-subtle'>{subtext}</span>
                </span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <div className='grow' />
          <Flex gap='sm' align='center' classNames='shrink-0' data-testid='company.view-as'>
            {reader && (
              <span className='whitespace-nowrap text-sm text-fg-subtle' data-testid='company.visible'>
                {reader.seeded.visible} of {reader.seeded.total} objects
                {reader.seeded.withheld > 0 ? ` · ${reader.seeded.withheld} facets withheld` : ''}
              </span>
            )}
            <span className='whitespace-nowrap ps-2 text-sm text-fg-subtle'>View as</span>
            <span className='flex items-center gap-1 rounded-md bg-input-surface ps-2'>
              {actor ? <ActorPill actor={actor} /> : <Icon.Icon icon='ph--eye--regular' />}
              <Select.Root
                items={items}
                value={[actorId ?? EVERYTHING]}
                onValueChange={({ value }) => handleActor(value[0] === EVERYTHING ? undefined : value[0])}
              >
                <Select.Trigger aria-label='View as' classNames='bg-transparent' data-testid='company.reader' />
                <Select.Content>
                  {items.map((item) => {
                    const entry = findActor(item.value);
                    return (
                      <Select.Item key={item.value} item={item}>
                        {entry ? (
                          <ActorRow actor={entry} />
                        ) : (
                          <>
                            <Icon.Icon icon='ph--eye--regular' />
                            <Select.ItemText>{item.label}</Select.ItemText>
                          </>
                        )}
                        <Select.ItemIndicator />
                      </Select.Item>
                    );
                  })}
                </Select.Content>
              </Select.Root>
            </span>
            {actor && (
              <Tag.Tag hue={actor.kind === 'person' ? 'sky' : actor.kind === 'agent' ? 'violet' : 'amber'}>
                {KIND_LABELS[actor.kind]}
              </Tag.Tag>
            )}
          </Flex>
        </Flex>
        <div className='dx-grow'>
          {tab === 'access' ? (
            <AccessTab
              model={model}
              actor={actor}
              onActorChange={handleActor}
              readers={readers}
              explain={explain}
              credential={credential}
              onGoto={handleGoto}
            />
          ) : reader ? (
            <OntologyTab
              key={reader.space.id}
              db={reader.space.db}
              spaceId={reader.space.id}
              model={model}
              actor={actor}
              view={view}
              readers={readers}
              mount={mount}
              onMountChange={setMount}
              goto={goto}
              onGone={handleGone}
              onExplain={handleExplain}
              onCredential={handleCredential}
            />
          ) : (
            <Loading data={{ reader: actor?.id ?? EVERYTHING }} />
          )}
        </div>
      </Tabs.Root>
    </WorkspaceProvider>
  );
};
