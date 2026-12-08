//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Typography from '@dxos/react-ui/Typography';

import { formatDuration } from '../format.ts';
import { useFollowTail } from '../hooks.ts';
import { type ScriptView } from '../types.ts';
import { StatusIcon } from './StatusIcon.tsx';

export type ScriptStackProps = {
  scripts: readonly ScriptView[];
  now: number;
};

/** The code-mode scripts the agent ran, oldest first, each with its source, its output and how long it took. */
export const ScriptStack = ({ scripts, now }: ScriptStackProps) => {
  const outputLines = scripts.reduce((total, script) => total + script.output.length, 0);
  const tailRef = useFollowTail<HTMLDivElement>(`${scripts.length}:${outputLines}`);
  return (
    <Panel.Root data-testid='scripts'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Scripts</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <Layout.Flex column gap='sm' classNames='p-2'>
              {scripts.length === 0 && <Typography.Text tone='muted'>No scripts yet.</Typography.Text>}
              {scripts.map((script) => (
                <Card.Root key={script.id} data-testid={`script-${script.id}`} data-status={script.status}>
                  <Card.Row
                    leading={<StatusIcon status={script.status} />}
                    trailing={
                      <Typography.Text tone='muted' mono>
                        {script.status} · {formatDuration((script.finishedAt ?? now) - script.startedAt)}
                      </Typography.Text>
                    }
                  >
                    <Typography.Text truncate>
                      {script.index}. {script.title}
                    </Typography.Text>
                  </Card.Row>
                  <SyntaxHighlighter
                    language='javascript'
                    scroll={false}
                    classNames='text-sm bg-group-surface rounded-sm'
                    wrapLongLines
                  >
                    {script.source}
                  </SyntaxHighlighter>
                  {script.output.length > 0 && (
                    <Typography.Text asChild mono tone='muted' classNames='text-sm whitespace-pre-wrap px-1'>
                      <pre data-testid={`script-${script.id}-output`}>{script.output.join('\n')}</pre>
                    </Typography.Text>
                  )}
                  {script.error && (
                    <Typography.Text mono classNames='text-sm text-error-text px-1'>
                      {script.error}
                    </Typography.Text>
                  )}
                </Card.Root>
              ))}
              <div ref={tailRef} />
            </Layout.Flex>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};
