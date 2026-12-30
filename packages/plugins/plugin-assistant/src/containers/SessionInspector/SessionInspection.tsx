//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Duration from 'effect/Duration';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import React, { useMemo } from 'react';

import { SessionConfig } from '@dxos/ai';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation, Feed, Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { type Space } from '@dxos/react-client/echo';
import { JsonHighlighter } from '@dxos/react-ui-syntax-highlighter';
import { getProcessSession } from '@dxos/react-ui-trace';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Status from '@dxos/react-ui/Status';

import {
  ChatDetailsSection,
  type Fact,
  Facts,
  SessionEvents,
  SessionState,
  SessionTranscript,
  SessionUsage,
  ThreadStatusTag,
  listThreads,
  selectThreadEvents,
  selectThreadMessages,
} from '#components';

import { type SessionTrajectory } from '../../chat-model/index.ts';
import { AssistantNamespace } from '../../namespace.ts';
import { InspectionTabs } from './InspectionTabs.tsx';
import { SessionContext } from './SessionContext.tsx';

/** A process tree changes with every call a process makes, more often than the panel can usefully redraw. */
const PROCESS_DEBOUNCE = Duration.millis(500);

const NO_PROCESSES = Atom.make<readonly Process.Process[]>([]);

/** The part of a session shown: one of its threads, main when `thread` is absent. */
export type ThreadScope = { readonly thread?: Trajectory.ThreadId };

/** Props of {@link SessionInspection}. */
export type SessionInspectionProps = {
  /** The session's space. */
  space: Space;
  /** The selected session, or the one the selected thread is in. */
  session: Agent.Session;
  /** The session's feed as read; `undefined` until the feed resolves. */
  trajectoryAtom: Atom.Atom<SessionTrajectory | undefined>;
  /** Absent to show the session as a whole. */
  scope?: ThreadScope;
};

/** A session, or one of its threads: its conversation, and everything stored and running for it. */
export const SessionInspection = ({ trajectoryAtom, ...props }: SessionInspectionProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const trajectory = useAtomValue(trajectoryAtom);
  return trajectory ? (
    <LoadedInspection {...props} trajectory={trajectory} />
  ) : (
    <Status.Empty>{t('inspector.no-feed.message')}</Status.Empty>
  );
};

SessionInspection.displayName = 'SessionInspection';

type LoadedInspectionProps = Omit<SessionInspectionProps, 'trajectoryAtom'> & { trajectory: SessionTrajectory };

const LoadedInspection = ({ space, session, trajectory, scope }: LoadedInspectionProps) => {
  const allEvents = useAtomValue(trajectory.events);
  const threadView = useAtomValue(trajectory.thread);
  const state = useAtomValue(trajectory.session);
  const view = useAtomValue(trajectory.view);
  const processes = useSessionProcesses(session, scope);
  const inThread = scope !== undefined;
  const thread = scope?.thread;
  const events = useMemo(
    () => (inThread ? selectThreadEvents(allEvents, threadView, thread) : allEvents),
    [allEvents, threadView, inThread, thread],
  );

  return (
    <InspectionTabs
      tabs={[
        ...(scope
          ? [
              {
                id: 'chat',
                fill: true,
                // Remounted per thread: the feed keeps its scroll position and measured rows by model.
                render: () => (
                  <SessionTranscript
                    key={thread ?? 'main'}
                    view={view}
                    thread={thread}
                    db={space.db}
                    classNames='h-full'
                  />
                ),
              } as const,
            ]
          : []),
        {
          id: 'details',
          render: () => (
            <>
              {scope && <ThreadFacts trajectory={trajectory} scope={scope} events={events.length} />}
              <SessionFacts session={session} events={allEvents.length} />
            </>
          ),
        },
        { id: 'state', render: () => <SessionState state={state} events={allEvents} processes={processes} /> },
        { id: 'usage', render: () => <SessionUsage events={events} /> },
        {
          id: 'context',
          render: () => <SessionContext space={space} session={session} trajectory={trajectory} thread={thread} />,
        },
        { id: 'events', fill: true, render: () => <SessionEvents events={events} /> },
      ]}
    />
  );
};

/** The processes this device runs for the session, or for one thread of it. */
const useSessionProcesses = (session: Agent.Session, scope?: ThreadScope): readonly Process.Process[] => {
  const monitor = Hooks.useCapability(Capabilities.ProcessManager);
  const processesAtom = useMemo(() => monitor?.processTreeAtom.pipe(Atom.debounce(PROCESS_DEBOUNCE)), [monitor]);
  const processes = useAtomValue(processesAtom ?? NO_PROCESSES);
  const inThread = scope !== undefined;
  const thread = scope?.thread;
  return useMemo(() => {
    const ids = new Set([session.id, Agent.feedEntityId(session)]);
    return processes.filter((process) => {
      const owner = getProcessSession(process);
      return (
        owner !== undefined &&
        ids.has(owner) &&
        (!inThread ||
          Option.getOrUndefined(Annotation.getDictionary(process.params.annotations, Process.ThreadAnnotation)) ===
            thread)
      );
    });
  }, [processes, session, inThread, thread]);
};

type ThreadFactsProps = { trajectory: SessionTrajectory; scope: ThreadScope; events: number };

const ThreadFacts = ({ trajectory, scope: { thread }, events }: ThreadFactsProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const view = useAtomValue(trajectory.view);
  const lane = view.lanes.find(({ id }) => id === thread);
  const row = listThreads(view.lanes).find(({ id }) => id === thread);
  const facts: readonly Fact[] = [
    { label: t('inspector.id.label'), value: thread ?? t('inspector.kind.main.label') },
    { label: t('inspector.kind.label'), value: row && t(`inspector.kind.${row.kind}.label`) },
    { label: t('inspector.status.label'), value: row && <ThreadStatusTag status={row.status} /> },
    { label: t('inspector.purpose.label'), value: lane?.purpose },
    {
      label: t('inspector.owner.label'),
      value: lane && [lane.owner.role, lane.owner.name, lane.owner.identity].filter(Boolean).join(' · '),
    },
    { label: t('inspector.created.label'), value: lane?.created },
    { label: t('inspector.waiting-on.label'), value: lane?.waitingOn },
    { label: t('inspector.beside.label'), value: lane?.beside?.join('\n') },
    { label: t('inspector.origin.label'), value: lane?.from },
    { label: t('inspector.merged.label'), value: lane?.merged },
    {
      label: t('inspector.flags.label'),
      value: [
        lane?.overlapped && t('inspector.overlapped.label'),
        lane?.backgrounded && t('inspector.backgrounded.label'),
      ]
        .filter(Boolean)
        .join(', '),
    },
    { label: t('inspector.messages.label'), value: selectThreadMessages(view.messages, view, thread).length },
    { label: t('inspector.events.label'), value: events },
  ];
  return (
    <ChatDetailsSection title={t('inspector.thread.label')}>
      <Facts testId='assistant.inspector.thread' facts={facts} />
    </ChatDetailsSection>
  );
};

const SessionFacts = ({ session, events }: { session: Agent.Session; events: number }) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const [snapshot] = useObject(session);
  const [feed] = useObject(session.feed);
  const owner = Obj.getParent(session);
  const project = Agent.peekProject(session);
  const feedObject = session.feed.target;
  const facts: readonly Fact[] = [
    { label: t('inspector.id.label'), value: session.id },
    { label: t('inspector.uri.label'), value: Obj.getURI(session) },
    { label: t('inspector.name.label'), value: snapshot.name },
    {
      label: t('inspector.owner.label'),
      value: owner && [Obj.getTypename(owner), Obj.getLabel(owner), Obj.getURI(owner)].filter(Boolean).join(' · '),
    },
    { label: t('inspector.project.label'), value: project && Obj.getURI(project) },
    { label: t('inspector.feed.label'), value: feed?.id ?? snapshot.feed.uri },
    { label: t('inspector.feed-uri.label'), value: feedObject && Feed.getFeedUri(feedObject) },
    { label: t('inspector.harness.label'), value: SessionConfig.harnessOf(snapshot.session) },
    { label: t('inspector.state.model.label'), value: snapshot.session?.model },
    { label: t('inspector.view-type.label'), value: snapshot.viewType },
    {
      label: t('inspector.remote.label'),
      value: snapshot.remote === undefined ? undefined : String(snapshot.remote),
    },
    { label: t('inspector.instructions.label'), value: snapshot.instructions?.uri },
    { label: t('inspector.tasks.label'), value: snapshot.tasks.length },
    { label: t('inspector.events.label'), value: events },
  ];
  return (
    <>
      <ChatDetailsSection title={t('inspector.session.label')}>
        <Facts testId='assistant.inspector.details' facts={facts} />
      </ChatDetailsSection>
      <ChatDetailsSection title={t('inspector.object.label')} defaultOpen={false}>
        <JsonHighlighter data={Obj.toJSON(snapshot)} classNames='text-xs' />
      </ChatDetailsSection>
    </>
  );
};
