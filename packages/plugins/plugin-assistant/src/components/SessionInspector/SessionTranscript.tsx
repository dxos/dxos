//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Database } from '@dxos/echo';
import { ChatThread } from '@dxos/react-ui-assistant';
import { useFeedModel } from '@dxos/react-ui-feed';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Status from '@dxos/react-ui/Status';
import type * as Util from '@dxos/react-ui/Util';

import { getBlockInfo, getTurn } from '../../chat-model/block-info.ts';
import { projectThread } from '../../chat-model/thread.ts';
import { type TrajectoryView } from '../../chat-model/trajectory-view.ts';
import { AssistantNamespace } from '../../namespace.ts';
import { inspectedObjectWidget } from './InspectedObject.tsx';
import { type InspectorSelection, selectThreadMessages } from './session-inspector.ts';

/** Props of {@link SessionTranscript}. */
export type SessionTranscriptProps = Util.ThemedClassName<{
  /** The session's messages and lanes. */
  view: TrajectoryView;
  /** The thread to show; main when absent. */
  thread?: Extract<InspectorSelection, { kind: 'thread' }>['thread'];
  /** Resolves the objects embedded in messages. */
  db?: Database.Database;
}>;

/** One thread's own messages in the chat's verbose view, with nothing folded away and nothing to act on. */
export const SessionTranscript = ({ view, thread, db, classNames }: SessionTranscriptProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const { messages } = useMemo(
    () =>
      projectThread({
        feedMessages: selectThreadMessages(view.messages, view, thread),
        discarded: view.discarded,
        laneOf: view.laneOf,
      }),
    [view, thread],
  );
  const model = useFeedModel(messages, { stops: 'prompt' });
  const objectImage = useMemo(() => inspectedObjectWidget(db), [db]);
  if (messages.length === 0) {
    return <Status.Empty>{t('inspector.no-messages.message')}</Status.Empty>;
  }

  return (
    <ChatThread.Root
      model={model}
      viewType='verbose'
      objectImage={objectImage}
      rewind={false}
      showTokens
      getBlockInfo={getBlockInfo}
      getTurn={getTurn}
    >
      <ChatThread.Viewport classNames={classNames} />
    </ChatThread.Root>
  );
};

SessionTranscript.displayName = 'SessionTranscript';
