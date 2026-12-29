//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Tag from '@dxos/react-ui/Tag';

import { AssistantNamespace } from '../../namespace.ts';
import { type ThreadRow, type ThreadRowStatus } from './session-inspector.ts';

const STATUS_HUES: Record<ThreadRowStatus, Tag.TagHue> = {
  idle: 'neutral',
  running: 'sky',
  waiting: 'amber',
  done: 'emerald',
  failed: 'rose',
};

/** Props of {@link ThreadStatusTag}. */
export type ThreadStatusTagProps = Pick<ThreadRow, 'kind' | 'status'>;

/** A thread's kind and status in one tag, coloured by the status. */
export const ThreadStatusTag = ({ kind, status }: ThreadStatusTagProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  return (
    <Tag.Tag hue={STATUS_HUES[status]} classNames='whitespace-nowrap'>
      {`${t(`inspector.kind.${kind}.label`)} · ${t(`inspector.status.${status}.label`)}`}
    </Tag.Tag>
  );
};

ThreadStatusTag.displayName = 'ThreadStatusTag';
