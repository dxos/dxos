//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { Meeting, MeetingActivity, MeetingOperation } from '#types';

import { MeetingNamespace } from '../../namespace.ts';

type MeetingTab = 'notes' | 'transcript' | 'summary' | 'call';

const TAB_ORDER: MeetingTab[] = ['notes', 'transcript', 'summary', 'call'];

const TAB_ICONS: Record<MeetingTab, string> = {
  notes: 'ph--note--regular',
  transcript: 'ph--subtitles--regular',
  summary: 'ph--list-bullets--regular',
  call: 'ph--phone-call--regular',
};

export type MeetingArticleProps = AppSurface.ObjectArticleProps<Meeting.Meeting>;

/** Stand-ins for the call manager's atoms, read unconditionally while the calls plugin is off. */
const NOT_JOINED = Atom.make(false);
const NO_ROOM = Atom.make<string | undefined>(undefined);
const NO_ACTIVITY = Atom.make<undefined>(undefined);

/**
 * Hub view for a meeting: a toolbar of tabs (notes / transcript / summary) over a single content
 * area that renders the selected component as an article surface.
 */
export const MeetingArticle = ({ role, subject: meeting, attendableId }: MeetingArticleProps) => {
  const { t } = UiHooks.useTranslation(MeetingNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const [tab, setTab] = useState<MeetingTab>('notes');
  // The Call tab is offered only when the calls plugin contributes a transport provider.
  const callAvailable = Hooks.useCapabilities(CallsCapabilities.CallTransportProvider).length > 0;
  const tabs = useMemo(() => (callAvailable ? TAB_ORDER : TAB_ORDER.filter((key) => key !== 'call')), [callAvailable]);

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

  // Transcription is toggled from the meeting while in its own call, which has no channel to carry the toggle.
  const callManager = Hooks.useCapabilities(CallsCapabilities.Manager)[0];
  const joined = useAtomValue(callManager?.joinedAtom ?? NOT_JOINED);
  const roomId = useAtomValue(callManager?.roomIdAtom ?? NO_ROOM);
  const transcriptionActivity = useAtomValue(
    callManager?.activityAtom(MeetingActivity.TRANSCRIPTION_KEY) ?? NO_ACTIVITY,
  );
  const transcriptionEnabled = MeetingActivity.isTranscriptionEnabled(transcriptionActivity);
  const inCall = joined && roomId === Obj.getURI(meeting);

  const handleToggleTranscription = useCallback(async () => {
    if (!transcriptionEnabled) {
      // The sink writes to the active meeting, and nothing else makes a meeting active in its own call.
      await invokePromise(MeetingOperation.SetActive, { object: meeting });
    }
    await invokePromise(MeetingOperation.SetTranscription, { enabled: !transcriptionEnabled });
  }, [invokePromise, meeting, transcriptionEnabled]);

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
              for (const key of tabs) {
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
            },
          ),
        )
        .subgraph(
          inCall &&
            ((builder) =>
              builder.action(
                'transcription',
                {
                  label: [
                    transcriptionEnabled ? 'stop-transcription.label' : 'start-transcription.label',
                    { ns: MeetingNamespace.key },
                  ],
                  icon: 'ph--subtitles--regular',
                  checked: transcriptionEnabled,
                  disposition: 'toolbar',
                  testId: 'meeting.toolbar.transcription',
                },
                () => void handleToggleTranscription(),
              )),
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
    [tab, tabs, hasSummary, handleGenerateSummary, inCall, transcriptionEnabled, handleToggleTranscription],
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
