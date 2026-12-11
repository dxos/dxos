//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { SyntaxHighlighter } from '@dxos/react-ui-syntax-highlighter';
import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { Tag } from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Typography from '@dxos/react-ui/Typography';

import { formatDuration, formatUsd } from '../format.ts';
import { useElapsed, useFollowTail } from '../hooks.ts';
import { type CallView, type ScriptView, type ServiceView } from '../types.ts';
import { StatusIcon } from './StatusIcon.tsx';

export type ScriptStackProps = {
  scripts: readonly ScriptView[];
  calls: readonly CallView[];
  services: readonly ServiceView[];
};

/**
 * The code-mode scripts the agent ran, oldest first, each with its source, its output, how long it took, and a pill
 * for each service call it made, as the call happens.
 */
export const ScriptStack = ({ scripts, calls, services }: ScriptStackProps) => {
  const outputLines = scripts.reduce((total, script) => total + script.output.length, 0);
  const tailRef = useFollowTail<HTMLDivElement>(`${scripts.length}:${outputLines}:${calls.length}`);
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
                <ScriptCard
                  key={script.id}
                  script={script}
                  calls={calls.filter((call) => call.scriptId === script.id)}
                  services={services}
                />
              ))}
              <div ref={tailRef} />
            </Layout.Flex>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

type ScriptCardProps = {
  script: ScriptView;
  calls: readonly CallView[];
  services: readonly ServiceView[];
};

const ScriptCard = ({ script, calls, services }: ScriptCardProps) => {
  const elapsed = useElapsed(script.startedAt, script.status === 'running');
  return (
    <Card.Root data-testid={`script-${script.index}`} data-status={script.status}>
      <Card.Row
        leading={<StatusIcon status={script.status} />}
        trailing={
          <Typography.Text tone='muted' mono>
            {script.status} ·{' '}
            {formatDuration(script.finishedAt !== undefined ? script.finishedAt - script.startedAt : elapsed)}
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
      {calls.length > 0 && (
        <Layout.Flex wrap gap='xs' classNames='px-1' data-testid={`script-${script.index}-calls`}>
          {calls.map((call) => (
            <CallPill key={call.id} call={call} service={services.find((service) => service.key === call.key)} />
          ))}
        </Layout.Flex>
      )}
      {script.output.length > 0 && (
        <Typography.Text asChild mono tone='muted' classNames='text-sm whitespace-pre-wrap px-1'>
          <pre data-testid={`script-${script.index}-output`}>{script.output.join('\n')}</pre>
        </Typography.Text>
      )}
      {script.error && (
        <Typography.Text mono classNames='text-sm text-error-text px-1 whitespace-pre-wrap'>
          {script.error}
        </Typography.Text>
      )}
    </Card.Root>
  );
};

const CALL_HUES = { pending: 'neutral', ok: 'info', failed: 'error' } as const;

/** One service call: the service, the method as the script called it, its status, and its cost when it was not free. */
const CallPill = ({ call, service }: { call: CallView; service?: ServiceView }) => (
  <Tag
    hue={CALL_HUES[call.status]}
    variant={call.status === 'pending' ? 'outline' : 'fill'}
    data-testid='call'
    data-status={call.status}
    title={call.error}
  >
    {service?.title ?? call.key} · {call.method} · {call.status}
    {call.costUsd > 0 && ` · ${formatUsd(call.costUsd)}`}
  </Tag>
);
