//
// Copyright 2024 DXOS.org
//

import React, { useMemo } from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Obj, Query } from '@dxos/echo';
import { useQuery, useResolveRef } from '@dxos/echo-react';
import { useMembers } from '@dxos/halo-react';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import { Transcription, foldAnnotations, useFeedModelAdapter } from '@dxos/react-ui-transcription';
import * as Panel from '@dxos/react-ui/Panel';
import { Message, type Transcript } from '@dxos/types';

import { useTranscriptionRecording } from '#hooks';

import { TranscriptionNamespace } from '../../namespace.ts';
import { renderByline } from '../../util/index.ts';

export type TranscriptionArticleProps = AppSurface.ObjectArticleProps<Transcript.Transcript>;

export const TranscriptionArticle = ({ role, subject: transcript, attendableId }: TranscriptionArticleProps) => {
  const db = Obj.getDatabase(transcript);
  const members = useMembers(db?.spaceId);
  const feed = useResolveRef(transcript.feed);
  const messages = useQuery(
    db,
    feed ? Query.select(Filter.type(Message.Message)).from(feed) : Query.select(Filter.nothing()),
  );
  // Annotations are messages of their own in the feed; the transcript shows them in the text they mark.
  const folded = useMemo(() => foldAnnotations(messages), [messages]);
  // The adapter rebuilds its model when the renderer changes, which a fresh closure on every render would do each time.
  const renderer = useMemo(() => renderByline(members), [members]);
  const model = useFeedModelAdapter(renderer, folded);

  // TODO(burdon): Remove if not mutable. E.g., finalized transcript.
  const { available, recording, partial, toggleRecording } = useTranscriptionRecording(transcript);
  const menuActions = useMenuBuilder(
    () =>
      MenuBuilder.make()
        .action(
          'toggle-recording',
          {
            label: [recording ? 'stop-recording.label' : 'start-recording.label', { ns: TranscriptionNamespace.key }],
            icon: recording ? 'ph--stop-circle--regular' : 'ph--microphone--regular',
            disabled: !available,
            disposition: 'toolbar',
            testId: 'transcription.toggle-recording',
          },
          toggleRecording,
        )
        .build(),
    [available, recording, toggleRecording],
  );

  return (
    <Panel.Root role={role}>
      {/* An embedding object (e.g. a meeting) owns recording, so only the standalone article offers it. */}
      {role === 'article' && (
        <Panel.Header>
          <ActionToolbar {...menuActions} attendableId={attendableId} />
        </Panel.Header>
      )}

      <Panel.Body asChild>
        <Transcription model={model} transcript={transcript} />
      </Panel.Body>

      {partial && (
        <Panel.Footer role='status' classNames='p-2 text-fg-muted'>
          {partial}
        </Panel.Footer>
      )}
    </Panel.Root>
  );
};

TranscriptionArticle.displayName = 'TranscriptionArticle';
