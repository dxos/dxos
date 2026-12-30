//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo, useState } from 'react';

import * as Agent from '@dxos/compute/Agent';
import { Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { type Space } from '@dxos/react-client/echo';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Splitter from '@dxos/react-ui/Splitter';
import * as Status from '@dxos/react-ui/Status';

import {
  type InspectorNode,
  type InspectorSelection,
  type InspectorSession,
  SessionTree,
  type ThreadRow,
  buildInspectorTree,
  listThreads,
  selectionNodeId,
} from '#components';

import { type SessionTrajectory, readSessionTrajectory } from '../../chat-model/index.ts';
import { AssistantNamespace } from '../../namespace.ts';
import { AgentInspection } from './AgentInspection.tsx';
import { SessionInspection } from './SessionInspection.tsx';

/** Props of {@link SessionInspector}. */
export type SessionInspectorProps = {
  /** The space whose agents and sessions are listed. */
  space: Space;
};

/**
 * Every agent, session and thread of a space in a tree, and beside it what is stored and running for the one selected.
 * It only reads: a session's feed is queried once its row is opened or selected, and nothing is written.
 */
export const SessionInspector = ({ space }: SessionInspectorProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const [selection, setSelection] = useState<InspectorSelection>();
  // Rows whose state differs from how they start out: sessions closed, since opening one reads its feed, others open.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const agents = useQuery(space.db, Filter.type(Agent.Agent));
  const sessions = useQuery(space.db, Filter.type(Agent.Session));

  const isOpen = useCallback(
    (node: Pick<InspectorNode, 'id' | 'kind'>) => toggled.has(node.id) === (node.kind === 'session'),
    [toggled],
  );
  const handleOpenChange = useCallback((node: InspectorNode, open: boolean) => {
    setToggled((current) => {
      const next = new Set(current);
      if (open === (node.kind === 'session')) {
        next.add(node.id);
      } else {
        next.delete(node.id);
      }
      return next;
    });
  }, []);
  const handleSelect = useCallback((next: InspectorSelection) => {
    setSelection(next);
    if (next.kind === 'session') {
      setToggled((current) => new Set([...current, selectionNodeId(next)]));
    }
  }, []);

  const trajectoryAtom = useMemo(
    () =>
      Atom.family((session: Agent.Session) =>
        Atom.make((get): SessionTrajectory | undefined => {
          const feed = get(session.feed.atom);
          return feed && readSessionTrajectory(feed);
        }),
      ),
    // A new space has none of the old one's sessions.
    [space],
  );

  const rootAtom = useMemo(
    () =>
      Atom.make((get) => {
        const untitled = t('inspector.untitled.label');
        const labelOf = (object: Obj.Unknown): string => {
          const snapshot = get(Obj.atom(object));
          const label = snapshot && Obj.getLabel(snapshot);
          return label ? label : untitled;
        };
        const threads = new Map<string, readonly ThreadRow[]>();
        const rows = sessions.map((session): InspectorSession => {
          const parent = Obj.getParent(session);
          if (isOpen({ id: selectionNodeId({ kind: 'session', session: session.id }), kind: 'session' })) {
            const trajectory = get(trajectoryAtom(session));
            threads.set(session.id, listThreads(trajectory ? get(trajectory.view).lanes : []));
          }
          return {
            id: session.id,
            label: labelOf(session),
            ...(Obj.instanceOf(Agent.Agent, parent) ? { agent: parent.id } : {}),
          };
        });
        return buildInspectorTree({
          agents: agents.map((agent) => ({ id: agent.id, label: labelOf(agent) })),
          sessions: rows,
          threads,
          labels: {
            unowned: t('inspector.unowned.label'),
            main: t('inspector.kind.main.label'),
            thread: (kind) => t(`inspector.kind.${kind}.label`),
          },
        });
      }),
    [agents, sessions, trajectoryAtom, isOpen, t],
  );
  const root = useAtomValue(rootAtom);

  const agent = selection?.kind === 'agent' ? agents.find(({ id }) => id === selection.agent) : undefined;
  const session =
    selection && selection.kind !== 'agent' ? sessions.find(({ id }) => id === selection.session) : undefined;

  return (
    <Splitter.Root
      orientation='horizontal'
      anchor='start'
      resizable
      defaultSize={20}
      minSize={10}
      data-testid='assistant.inspector'
    >
      <Splitter.Panel position='start'>
        <Panel.Root>
          <Panel.Body asChild>
            <ScrollArea.Root orientation='vertical'>
              <ScrollArea.Viewport>
                {root.children?.length ? (
                  <SessionTree
                    root={root}
                    selection={selection}
                    isOpen={isOpen}
                    onOpenChange={handleOpenChange}
                    onSelect={handleSelect}
                  />
                ) : (
                  <Status.Empty>{t('inspector.empty.message')}</Status.Empty>
                )}
              </ScrollArea.Viewport>
            </ScrollArea.Root>
          </Panel.Body>
        </Panel.Root>
      </Splitter.Panel>
      <Splitter.ResizeTrigger />
      <Splitter.Panel position='end'>
        {agent ? (
          <AgentInspection key={agent.id} agent={agent} sessions={sessions} />
        ) : session && selection?.kind !== 'agent' ? (
          <SessionInspection
            // Remounted per row, so nothing read for one session shows for another while it loads.
            key={session.id}
            space={space}
            session={session}
            trajectoryAtom={trajectoryAtom(session)}
            scope={selection?.kind === 'thread' ? { thread: selection.thread } : undefined}
          />
        ) : (
          <Panel.Root>
            <Panel.Body>
              <Status.Empty>{t('inspector.no-selection.message')}</Status.Empty>
            </Panel.Body>
          </Panel.Root>
        )}
      </Splitter.Panel>
    </Splitter.Root>
  );
};

SessionInspector.displayName = 'SessionInspector';
