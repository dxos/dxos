//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import type * as Trajectory from '@dxos/compute/Trajectory';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { AssistantNamespace } from '../../namespace.ts';
import { DataTable } from './DataTable.tsx';
import { type TokenUsage, computeUsage } from './session-inspector.ts';

/** Props of {@link SessionUsage}. */
export type SessionUsageProps = {
  /** The events of the session or thread whose turns are listed. */
  events: readonly Trajectory.Event[];
};

/** Tokens each turn used and their total, with how much of the input the prompt cache served. */
export const SessionUsage = ({ events }: SessionUsageProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const { turns, total } = useMemo(() => computeUsage(events), [events]);
  return (
    <DataTable
      testId='assistant.inspector.usage'
      columns={[
        { label: t('inspector.usage.turn.label') },
        { label: t('inspector.usage.model.label') },
        { label: t('inspector.usage.result.label') },
        { label: t('inspector.usage.calls.label'), numeric: true },
        { label: t('inspector.usage.input.label'), numeric: true },
        { label: t('inspector.usage.cache-read.label'), numeric: true },
        { label: t('inspector.usage.cache-write.label'), numeric: true },
        { label: t('inspector.usage.output.label'), numeric: true },
      ]}
      rows={turns.map((usage, index) => ({
        id: usage.turn ?? 'outside',
        cells: [
          usage.started ?? t(usage.turn === undefined ? 'inspector.usage.outside.label' : 'inspector.unknown.label'),
          usage.model ?? '',
          usage.error ?? usage.finishReason ?? (usage.turn === undefined ? '' : t('inspector.status.running.label')),
          ...usageCells(usage),
        ].map((cell, column) => <span key={`${index}:${column}`}>{cell}</span>),
      }))}
      footer={[t('inspector.usage.total.label'), '', '', ...usageCells(total)]}
    />
  );
};

SessionUsage.displayName = 'SessionUsage';

const usageCells = ({ calls, input, cacheRead, cacheWrite, output }: TokenUsage): string[] => [
  calls.toLocaleString(),
  input.toLocaleString(),
  input > 0 ? `${cacheRead.toLocaleString()} (${Math.round((cacheRead / input) * 100)}%)` : '0',
  cacheWrite.toLocaleString(),
  output.toLocaleString(),
];
