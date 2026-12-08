//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Typography from '@dxos/react-ui/Typography';

import { formatDuration } from '../format.ts';
import { useFollowTail } from '../hooks.ts';
import { type ScriptView, type TranscriptEntry } from '../types.ts';
import { StatusIcon } from './StatusIcon.tsx';

export type AssistantPanelProps = {
  transcript: readonly TranscriptEntry[];
  scripts: readonly ScriptView[];
  now: number;
};

/** The conversation: the user's request, the assistant's narration, and a line for each script it ran. */
export const AssistantPanel = ({ transcript, scripts, now }: AssistantPanelProps) => {
  const tailRef = useFollowTail<HTMLDivElement>(transcript.length);
  return (
    <Panel.Root data-testid='assistant'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Assistant</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <Layout.Flex column gap='md' classNames='p-2'>
              {transcript.map((entry) => {
                if (entry.kind === 'message') {
                  return entry.role === 'user' ? (
                    <Card.Root key={entry.id} data-testid='message-user'>
                      <Card.Row icon='ph--user--regular' align='start'>
                        <Typography.Text classNames='whitespace-normal'>{entry.text}</Typography.Text>
                      </Card.Row>
                    </Card.Root>
                  ) : (
                    <Card.Root key={entry.id} border={false} data-testid='message-assistant'>
                      <Card.Row icon='ph--sparkle--regular' align='start'>
                        <Typography.Text classNames='whitespace-normal'>{entry.text}</Typography.Text>
                      </Card.Row>
                    </Card.Root>
                  );
                }

                const script = scripts.find((candidate) => candidate.id === entry.id);
                return (
                  script && (
                    <Card.Root key={entry.id} border={false} data-testid='message-script'>
                      <Card.Row
                        leading={<StatusIcon status={script.status} />}
                        trailing={
                          <Typography.Text tone='muted' mono>
                            {formatDuration((script.finishedAt ?? now) - script.startedAt)}
                          </Typography.Text>
                        }
                      >
                        <Typography.Text tone='muted' truncate>
                          Ran script {script.index}: {script.title}
                        </Typography.Text>
                      </Card.Row>
                    </Card.Root>
                  )
                );
              })}
              <div ref={tailRef} />
            </Layout.Flex>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};
