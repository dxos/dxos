//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import { type Task } from '@dxos/types';

import { statusIcon, statusTextStyle } from '../../util/status-icons.ts';

/** Props of {@link StatusIcon}. */
export type StatusIconProps = {
  /** The status of the task or step. */
  status: Task.Status;
  /** An agent is at work on the item; only a `started` one spins for it. */
  working?: boolean;
};

/** The glyph of a task's or a step's status: `started` spins while an agent works on it, and is an hourglass otherwise. */
export const StatusIcon = ({ status, working = false }: StatusIconProps) =>
  working && status === 'started' ? (
    <Icon.Icon icon='ph--spinner--regular' classNames='text-info-text' spin />
  ) : (
    <Icon.Icon icon={statusIcon(status)} classNames={statusTextStyle(status)} />
  );

StatusIcon.displayName = 'StatusIcon';
