//
// Copyright 2025 DXOS.org
//

import React, { Suspense, useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Obj, Query, Ref, Type } from '@dxos/echo';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import { useViewState, useViewStateActions } from '@dxos/react-ui-attention';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { Meeting, MeetingOperation, MeetingView } from '#types';

import { MeetingNamespace } from '../../namespace.ts';

type BuiltInTab = 'notes' | 'transcript' | 'summary' | 'call';

const TAB_ORDER: BuiltInTab[] = ['notes', 'transcript', 'summary', 'call'];

const TAB_ICONS: Record<BuiltInTab, string> = {
  notes: 'ph--note--regular',
  transcript: 'ph--subtitles--regular',
  summary: 'ph--list-bullets--regular',
  call: 'ph--phone-call--regular',
};

export type MeetingArticleProps = AppSurface.ObjectArticleProps<Meeting.Meeting> & {
  /** The object a companion meeting sits beside; its selected tab is kept apart from the article's, under this EID. */
  companionTo?: Obj.Unknown;
};

/**
 * Hub view for a meeting: a toolbar of tabs (notes / transcript / summary, then those other plugins contribute
 * as `AppCapabilities.ObjectTab`) over a single content area that renders the selected tab.
 */
export const MeetingArticle = ({ role, subject: meeting, attendableId, companionTo }: MeetingArticleProps) => {
  const { t } = UiHooks.useTranslation(MeetingNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  // The tab is view state, so a follower shows the leader's tab. A companion's is keyed by the object it sits beside,
  // which is on the leader's plank and so among the contexts a follower receives.
  const viewKey = Obj.getURI(companionTo ?? meeting);
  const aspect = companionTo ? MeetingView.companionAspect : MeetingView.aspect;
  const { tab: selectedTab } = useViewState(aspect, viewKey);
  const { update: updateView } = useViewStateActions(aspect, viewKey);
  const setTab = useCallback((tab: string) => updateView((prev) => ({ ...prev, tab })), [updateView]);
  // The Call tab is offered only when the calls plugin contributes a transport provider.
  const callAvailable = Hooks.useCapabilities(CallsCapabilities.CallTransportProvider).length > 0;
  const builtInTabs = useMemo(
    () => (callAvailable ? TAB_ORDER : TAB_ORDER.filter((key) => key !== 'call')),
    [callAvailable],
  );
  const allObjectTabs = Hooks.useCapabilities(AppCapabilities.ObjectTab);
  const objectTabs = useMemo(
    () => allObjectTabs.filter(({ host }) => host === Type.getTypename(Meeting.Meeting)),
    [allObjectTabs],
  );
  // Falls back to notes when the selected tab's plugin is gone.
  const tab =
    builtInTabs.includes(selectedTab as BuiltInTab) || objectTabs.some(({ id }) => id === selectedTab)
      ? selectedTab
      : 'notes';
  const objectTab = objectTabs.find(({ id }) => id === tab);

  // A query, not the raw array, so deleted attachments drop out.
  const db = Obj.getDatabase(meeting);
  const attachments = useQuery(db, Query.select(Filter.id(meeting.id)).reference('attachments'));
  const handleAttach = useCallback(
    (object: Obj.Unknown) => {
      invariant(db, 'meeting is not in a database');
      db.add(object);
      Obj.update(meeting, (meeting) => {
        if (meeting.attachments) {
          meeting.attachments.push(Ref.make(object));
        } else {
          meeting.attachments = [Ref.make(object)];
        }
      });
    },
    [db, meeting],
  );

  // Subscribed to their own refs (not a plain `useObject(meeting)` snapshot) because these values are
  // handed to child surfaces (e.g. MarkdownArticle) which call `useObject` themselves and need the
  // live object.
  const notes = useResolveRef(meeting.notes);
  const transcript = useResolveRef(meeting.transcript);
  const summary = useResolveRef(meeting.summary);

  const hasSummary = !!summary && summary.content.length > 0;

  const handleGenerateSummary = useCallback(async () => {
    await invokePromise(MeetingOperation.Summarize, { meeting });
  }, [invokePromise, meeting]);

  // Toolbar tabs (single-select toggle group) + a generate/regenerate-summary action.
  const menuActions = useMenuBuilder(
    () =>
      MenuBuilder.make()
        .root({ label: ['meeting-toolbar.menu', { ns: MeetingNamespace.key }] })
        .subgraph((builder) =>
          builder.group(
            'tab',
            {
              label: ['meeting-tabs.menu', { ns: MeetingNamespace.key }],
              iconOnly: true,
              variant: 'toggleGroup',
              selectCardinality: 'single',
              value: tab,
            },
            (group) => {
              for (const key of builtInTabs) {
                group.action(
                  key,
                  {
                    label: [`${key}.label`, { ns: MeetingNamespace.key }],
                    icon: TAB_ICONS[key],
                    checked: tab === key,
                  },
                  () => setTab(key),
                );
              }
              for (const { id, label, icon } of objectTabs) {
                group.action(id, { label, icon, checked: tab === id }, () => setTab(id));
              }
            },
          ),
        )
        .separator()
        .menu('more', (group) => [
          group.action(
            'generate-summary',
            {
              label: [hasSummary ? 'regenerate-summary.label' : 'generate-summary.label', { ns: MeetingNamespace.key }],
              icon: 'ph--book-open-text--regular',
            },
            handleGenerateSummary,
          ),
        ])
        .build(),
    [tab, setTab, builtInTabs, objectTabs, hasSummary, handleGenerateSummary],
  );

  const callData = useMemo(
    () => (callAvailable ? { subject: { roomId: Obj.getURI(meeting) }, attendableId } : undefined),
    [callAvailable, meeting, attendableId],
  );

  const articleData = useMemo(() => {
    switch (tab) {
      case 'notes':
        return notes ? { subject: notes, attendableId } : undefined;
      case 'transcript':
        return transcript ? { subject: transcript, attendableId } : undefined;
      case 'summary':
        return hasSummary ? { subject: summary, attendableId } : undefined;
      default:
        return undefined;
    }
  }, [tab, attendableId, notes, transcript, summary, hasSummary]);

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <ActionToolbar {...menuActions} attendableId={attendableId} />
      </Panel.Header>

      {tab === 'call' && callData && (
        <Panel.Body>
          <Surface.Surface type={AppSurface.Article} data={callData} limit={1} />
        </Panel.Body>
      )}
      {objectTab && (
        <Panel.Body>
          {/* A contributed component may be lazy; suspending here keeps the meeting's toolbar up while it loads. */}
          <Suspense>
            <objectTab.component
              role={role}
              attendableId={attendableId}
              subject={meeting}
              attachment={attachments.filter(Obj.isObject).find(objectTab.match)}
              attach={handleAttach}
            />
          </Suspense>
        </Panel.Body>
      )}
      {tab !== 'call' && articleData && (
        <Panel.Body>
          {/* The transcript as a section, so it brings no recording toolbar: the meeting's own toolbar controls transcription. */}
          <Surface.Surface
            type={tab === 'transcript' ? AppSurface.Section : AppSurface.Article}
            data={articleData}
            limit={1}
          />
        </Panel.Body>
      )}
    </Panel.Root>
  );
};

MeetingArticle.displayName = 'MeetingArticle';
